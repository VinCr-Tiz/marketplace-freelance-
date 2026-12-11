const express = require('express');
const pool = require('../db');
const {
  asyncHandler, fail, parseId, nonEmptyText,
} = require('../http');
const { requireAuth } = require('../middleware');
const { participantProject } = require('../workspace-access');

const router = express.Router();

function ratingOf(value) {
  const rating = Number(value);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    fail(400, 'امتیاز باید عددی صحیح بین ۱ تا ۵ باشد');
  }
  return rating;
}

// POST /api/projects/:id/reviews - each participant reviews the other once.
router.post(['/api/projects/:id/reviews', '/projects/:id/reviews'],
  requireAuth, asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const { project, role } = await participantProject(id, req.session.user.id);
    if (project.status !== 'completed') {
      fail(409, 'ثبت نظر و امتیاز فقط پس از تکمیل پروژه مجاز است');
    }

    const rating = ratingOf(req.body?.rating);
    const comment = nonEmptyText(req.body?.comment, 'متن نظر', 3, 3000);
    const revieweeId = role === 'employer' ? project.freelancer_id : project.employer_id;

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        'SELECT project_id FROM projects WHERE project_id = $1 FOR UPDATE',
        [project.project_id]
      );
      const existing = await client.query(
        'SELECT 1 FROM project_reviews WHERE project_id = $1 AND reviewer_id = $2',
        [project.project_id, req.session.user.id]
      );
      if (existing.rows[0]) {
        fail(409, 'شما قبلاً برای این پروژه نظر ثبت کرده‌اید');
      }
      const { rows } = await client.query(
        `INSERT INTO project_reviews
           (project_id, reviewer_id, reviewee_id, rating, comment)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING review_id AS id, rating, comment, created_at`,
        [project.project_id, req.session.user.id, revieweeId, rating, comment]
      );
      await client.query('COMMIT');
      res.status(201).json({
        message: 'نظر و امتیاز شما ثبت شد',
        review: rows[0],
      });
    } catch (err) {
      await client.query('ROLLBACK');
      if (err.code === '23505') fail(409, 'شما قبلاً برای این پروژه نظر ثبت کرده‌اید');
      throw err;
    } finally {
      client.release();
    }
  }));

// GET /api/users/:id/reviews - public reviews received by a user.
router.get(['/api/users/:id/reviews', '/users/:id/reviews'], requireAuth,
  asyncHandler(async (req, res) => {
    const userId = parseId(req.params.id);
    const [summary, reviews] = await Promise.all([
      pool.query(
        `SELECT count(*)::int AS count,
                COALESCE(round(avg(rating)::numeric, 2), 0) AS average
           FROM project_reviews WHERE reviewee_id = $1`, [userId]
      ),
      pool.query(
        `SELECT r.review_id AS id, r.rating, r.comment, r.created_at,
                r.reviewer_id, u.first_name, u.last_name, p.project_id, p.title
           FROM project_reviews r
           JOIN users u ON u.user_id = r.reviewer_id
           JOIN projects p ON p.project_id = r.project_id
          WHERE r.reviewee_id = $1
          ORDER BY r.created_at DESC, r.review_id DESC`, [userId]
      ),
    ]);
    res.json({
      averageRating: Number(summary.rows[0].average),
      reviewCount: summary.rows[0].count,
      reviews: reviews.rows.map((review) => ({
        id: Number(review.id),
        rating: review.rating,
        comment: review.comment,
        createdAt: review.created_at,
        reviewer: {
          id: Number(review.reviewer_id),
          name: `${review.first_name} ${review.last_name}`,
        },
        project: { id: Number(review.project_id), title: review.title },
      })),
    });
  }));

module.exports = router;
