const express = require('express');
const pool = require('../db');
const { asyncHandler, parseId } = require('../http');
const { requireAuth } = require('../middleware');
const { workspaceSnapshot } = require('../workspace-access');

const router = express.Router();

// GET /api/my/workspaces - projects where the signed-in user is a participant.
router.get(['/api/my/workspaces', '/my-workspaces'], requireAuth,
  asyncHandler(async (req, res) => {
    const userId = req.session.user.id;
    const { rows } = await pool.query(
      `SELECT p.project_id AS id, p.employer_id, p.freelancer_id,
              p.title, p.status, p.price_type, p.budget,
              p.agreed_amount, p.agreed_days, p.completed_at, p.updated_at,
              e.first_name AS employer_first_name, e.last_name AS employer_last_name,
              f.first_name AS freelancer_first_name, f.last_name AS freelancer_last_name,
              (SELECT count(*)::int FROM project_messages m
                WHERE m.project_id = p.project_id
                  AND m.sender_id <> $1 AND m.read_at IS NULL) AS unread_count,
              (SELECT count(*)::int FROM project_submissions s
                WHERE s.project_id = p.project_id AND s.status = 'pending') AS pending_submissions,
              EXISTS (SELECT 1 FROM project_reviews r
                       WHERE r.project_id = p.project_id AND r.reviewer_id = $1) AS reviewed_by_me
         FROM projects p
         JOIN users e ON e.user_id = p.employer_id
         JOIN users f ON f.user_id = p.freelancer_id
        WHERE (p.employer_id = $1 OR p.freelancer_id = $1)
          AND p.status <> 'cancelled'
        ORDER BY p.updated_at DESC, p.project_id DESC`, [userId]
    );

    res.json({
      workspaces: rows.map((row) => {
        const isEmployer = Number(row.employer_id) === Number(userId);
        return {
          id: Number(row.id),
          title: row.title,
          status: row.status,
          priceType: row.price_type,
          budget: Number(row.budget),
          agreedAmount: row.agreed_amount === null ? null : Number(row.agreed_amount),
          agreedDays: row.agreed_days,
          completedAt: row.completed_at,
          updatedAt: row.updated_at,
          role: isEmployer ? 'employer' : 'freelancer',
          counterpartName: isEmployer
            ? `${row.freelancer_first_name} ${row.freelancer_last_name}`
            : `${row.employer_first_name} ${row.employer_last_name}`,
          unreadCount: row.unread_count,
          pendingSubmissions: row.pending_submissions,
          canReview: row.status === 'completed' && !row.reviewed_by_me,
        };
      }),
    });
  }));

// GET /api/projects/:id/workspace - private workspace for the two participants.
router.get(['/api/projects/:id/workspace', '/projects/:id/workspace'],
  requireAuth, asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    res.json({ workspace: await workspaceSnapshot(id, req.session.user.id) });
  }));

module.exports = router;
