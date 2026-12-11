const express = require('express');
const pool = require('../db');
const { asyncHandler, parseId, nonEmptyText, fail } = require('../http');
const { requireAuth } = require('../middleware');
const { participantProject } = require('../workspace-access');

const router = express.Router();

async function messageList(projectId, userId) {
  const [messages, unread] = await Promise.all([
    pool.query(
      `SELECT m.message_id AS id, m.body, m.created_at, m.read_at,
              m.sender_id, u.first_name, u.last_name
         FROM project_messages m
         JOIN users u ON u.user_id = m.sender_id
        WHERE m.project_id = $1
        ORDER BY m.created_at ASC, m.message_id ASC
        LIMIT 300`, [projectId]
    ),
    pool.query(
      `SELECT count(*)::int AS n FROM project_messages
        WHERE project_id = $1 AND sender_id <> $2 AND read_at IS NULL`,
      [projectId, userId]
    ),
  ]);

  return {
    messages: messages.rows.map((message) => ({
      id: Number(message.id),
      body: message.body,
      createdAt: message.created_at,
      readAt: message.read_at,
      senderId: Number(message.sender_id),
      senderName: `${message.first_name} ${message.last_name}`,
      isMine: Number(message.sender_id) === Number(userId),
    })),
    unreadCount: unread.rows[0].n,
  };
}

// GET /api/projects/:id/messages - conversation history for participants.
router.get(['/api/projects/:id/messages', '/projects/:id/messages'],
  requireAuth, asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const { project } = await participantProject(id, req.session.user.id);
    res.json(await messageList(project.project_id, req.session.user.id));
  }));

// POST /api/projects/:id/messages - send a text message in the project.
router.post(['/api/projects/:id/messages', '/projects/:id/messages'],
  requireAuth, asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const { project } = await participantProject(id, req.session.user.id);
    if (['draft', 'open', 'cancelled'].includes(project.status)) {
      fail(409, 'در وضعیت فعلی پروژه ارسال پیام مجاز نیست');
    }
    const body = nonEmptyText(req.body?.body, 'متن پیام', 1, 2000);

    const { rows } = await pool.query(
      `INSERT INTO project_messages (project_id, sender_id, body)
       VALUES ($1, $2, $3)
       RETURNING message_id AS id, body, created_at, read_at, sender_id`,
      [project.project_id, req.session.user.id, body]
    );
    const message = rows[0];
    res.status(201).json({
      message: 'پیام ارسال شد',
      item: {
        id: Number(message.id),
        body: message.body,
        createdAt: message.created_at,
        readAt: message.read_at,
        senderId: Number(message.sender_id),
        senderName: `${req.session.user.firstName} ${req.session.user.lastName}`,
        isMine: true,
      },
    });
  }));

// POST /api/projects/:id/messages/read - mark the other party's messages read.
router.post(['/api/projects/:id/messages/read', '/projects/:id/messages/read'],
  requireAuth, asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const { project } = await participantProject(id, req.session.user.id);
    const { rowCount } = await pool.query(
      `UPDATE project_messages SET read_at = now()
        WHERE project_id = $1 AND sender_id <> $2 AND read_at IS NULL`,
      [project.project_id, req.session.user.id]
    );
    res.json({ message: 'پیام‌ها خوانده شدند', marked: rowCount });
  }));

module.exports = router;
