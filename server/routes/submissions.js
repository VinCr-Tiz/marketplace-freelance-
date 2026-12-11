const express = require('express');
const pool = require('../db');
const {
  asyncHandler, fail, parseId, nonEmptyText, optionalText,
} = require('../http');
const { requireAuth } = require('../middleware');
const { participantProject } = require('../workspace-access');

const router = express.Router();

function resultLink(value) {
  const link = nonEmptyText(value, 'لینک نتیجه کار', 5, 2000);
  let parsed;
  try {
    parsed = new URL(link);
  } catch {
    fail(400, 'لینک نتیجه کار باید یک آدرس معتبر باشد');
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    fail(400, 'لینک نتیجه کار باید با http یا https شروع شود');
  }
  return link;
}

// POST /api/projects/:id/submissions - the selected freelancer delivers work.
router.post(['/api/projects/:id/submissions', '/projects/:id/submissions'],
  requireAuth, asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { project, role } = await participantProject(id, req.session.user.id, client);
      if (role !== 'freelancer') {
        fail(403, 'فقط فریلنسر منتخب مجاز به تحویل نتیجه کار است');
      }
      const locked = await client.query(
        'SELECT status FROM projects WHERE project_id = $1 FOR UPDATE',
        [project.project_id]
      );
      if (!['in_progress', 'revision_requested'].includes(locked.rows[0].status)) {
        fail(409, 'تحویل کار فقط در وضعیت در حال انجام یا نیازمند اصلاح مجاز است');
      }

      const title = nonEmptyText(req.body?.title, 'عنوان تحویل', 3, 200);
      const description = nonEmptyText(req.body?.description, 'توضیحات تحویل', 5, 5000);
      const link = resultLink(req.body?.link);

      const { rows } = await client.query(
        `INSERT INTO project_submissions
           (project_id, freelancer_id, title, description, result_link, status)
         VALUES ($1, $2, $3, $4, $5, 'pending')
         RETURNING submission_id AS id, title, description, result_link, status, created_at`,
        [project.project_id, req.session.user.id, title, description, link]
      );
      await client.query(
        `UPDATE projects SET status = 'submitted', updated_at = now()
          WHERE project_id = $1`, [project.project_id]
      );
      await client.query('COMMIT');
      res.status(201).json({
        message: 'نتیجه کار با موفقیت تحویل داده شد',
        submission: rows[0],
      });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }));

// POST /api/submissions/:id/review - owner approves or requests a revision.
router.post(['/api/submissions/:id/review', '/submissions/:id/review'],
  requireAuth, asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const action = req.body?.action;
    if (!['approve', 'revision'].includes(action)) {
      fail(400, 'عملیات بررسی باید approve یا revision باشد');
    }
    const feedback = optionalText(req.body?.feedback, 'توضیحات بررسی', 3000);
    if (action === 'revision' && !feedback) {
      fail(400, 'برای درخواست اصلاح، توضیحات الزامی است');
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query(
        `SELECT s.submission_id, s.project_id, s.status AS submission_status,
                p.employer_id, p.status AS project_status
           FROM project_submissions s
           JOIN projects p ON p.project_id = s.project_id
          WHERE s.submission_id = $1
          FOR UPDATE OF s, p`, [id]
      );
      const submission = rows[0];
      if (!submission) fail(404, 'تحویل کار یافت نشد');
      if (Number(submission.employer_id) !== Number(req.session.user.id)) {
        fail(403, 'فقط کارفرمای مالک پروژه مجاز به بررسی تحویل است');
      }
      if (submission.project_status !== 'submitted' || submission.submission_status !== 'pending') {
        fail(409, 'این تحویل در وضعیت قابل بررسی نیست');
      }

      const nextSubmissionStatus = action === 'approve' ? 'approved' : 'revision_requested';
      await client.query(
        `UPDATE project_submissions
            SET status = $1, review_feedback = $2, reviewed_by = $3, reviewed_at = now()
          WHERE submission_id = $4`,
        [nextSubmissionStatus, feedback, req.session.user.id, id]
      );

      if (action === 'approve') {
        await client.query(
          `UPDATE projects
              SET status = 'completed', completed_at = now(), updated_at = now()
            WHERE project_id = $1`, [submission.project_id]
        );
      } else {
        await client.query(
          `UPDATE projects SET status = 'revision_requested', updated_at = now()
            WHERE project_id = $1`, [submission.project_id]
        );
      }

      await client.query('COMMIT');
      res.json({
        message: action === 'approve'
          ? 'نتیجه کار تایید شد و پروژه تکمیل شد'
          : 'درخواست اصلاح ثبت شد',
        status: action === 'approve' ? 'completed' : 'revision_requested',
      });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }));

module.exports = router;
