const pool = require('./db');
const { fail, parseId } = require('./http');

const PARTICIPANT_SELECT = `
  SELECT p.*,
         e.first_name AS employer_first_name, e.last_name AS employer_last_name,
         e.email AS employer_email,
         ep.professional_title AS employer_title, ep.bio AS employer_bio,
         ep.location AS employer_location, ep.profile_id AS employer_profile_id,
         f.first_name AS freelancer_first_name, f.last_name AS freelancer_last_name,
         f.email AS freelancer_email,
         fp.professional_title AS freelancer_title, fp.bio AS freelancer_bio,
         fp.location AS freelancer_location, fp.profile_id AS freelancer_profile_id
    FROM projects p
    JOIN users e ON e.user_id = p.employer_id
    LEFT JOIN profiles_user ep ON ep.user_id = e.user_id
    LEFT JOIN users f ON f.user_id = p.freelancer_id
    LEFT JOIN profiles_user fp ON fp.user_id = f.user_id
   WHERE p.project_id = $1
`;

async function participantProject(projectId, userId, client = pool) {
  const id = parseId(projectId);
  const { rows } = await client.query(PARTICIPANT_SELECT, [id]);
  const project = rows[0];
  if (!project) fail(404, 'پروژه یافت نشد');
  if (!project.freelancer_id) {
    fail(409, 'فضای کاری پس از پذیرش پیشنهاد یک فریلنسر فعال می‌شود');
  }

  const isEmployer = Number(project.employer_id) === Number(userId);
  const isFreelancer = Number(project.freelancer_id) === Number(userId);
  if (!isEmployer && !isFreelancer) {
    fail(403, 'شما به فضای کاری این پروژه دسترسی ندارید');
  }

  return {
    project,
    role: isEmployer ? 'employer' : 'freelancer',
    isEmployer,
    isFreelancer,
  };
}

function permissions(project, role) {
  const status = project.status;
  const active = ['in_progress', 'revision_requested'].includes(status);
  return {
    canMessage: !['draft', 'open', 'cancelled'].includes(status),
    canSubmit: role === 'freelancer' && active,
    canReviewSubmission: role === 'employer' && status === 'submitted',
    canReviewProject: status === 'completed',
  };
}

function person(row, prefix, userId) {
  if (!row[`${prefix}_first_name`]) return null;
  return {
    id: Number(userId),
    firstName: row[`${prefix}_first_name`],
    lastName: row[`${prefix}_last_name`],
    professionalTitle: row[`${prefix}_title`],
    bio: row[`${prefix}_bio`],
    location: row[`${prefix}_location`],
  };
}

async function workspaceSnapshot(projectId, userId) {
  const { project, role, isEmployer } = await participantProject(projectId, userId);
  const [
    messages, submissions, reviews, proposal, categories, skills, unread,
  ] = await Promise.all([
    pool.query(
      `SELECT m.message_id AS id, m.body, m.created_at, m.read_at,
              m.sender_id, u.first_name, u.last_name
         FROM project_messages m
         JOIN users u ON u.user_id = m.sender_id
        WHERE m.project_id = $1
        ORDER BY m.created_at ASC, m.message_id ASC
        LIMIT 300`, [project.project_id]
    ),
    pool.query(
      `SELECT s.submission_id AS id, s.title, s.description, s.result_link,
              s.status, s.review_feedback, s.reviewed_at, s.created_at,
              rv.first_name AS reviewer_first_name, rv.last_name AS reviewer_last_name
         FROM project_submissions s
         LEFT JOIN users rv ON rv.user_id = s.reviewed_by
        WHERE s.project_id = $1
        ORDER BY s.created_at DESC, s.submission_id DESC`, [project.project_id]
    ),
    pool.query(
      `SELECT r.review_id AS id, r.reviewer_id, r.reviewee_id, r.rating, r.comment,
              r.created_at, u.first_name, u.last_name
         FROM project_reviews r
         JOIN users u ON u.user_id = r.reviewer_id
        WHERE r.project_id = $1
        ORDER BY r.created_at ASC, r.review_id ASC`, [project.project_id]
    ),
    pool.query(
      `SELECT proposal_id AS id, proposed_amount, cover_letter,
              estimated_hours, estimated_days, created_at
         FROM proposals
        WHERE project_id = $1 AND freelancer_id = $2`,
      [project.project_id, project.freelancer_id]
    ),
    pool.query(
      `SELECT c.category_id AS id, c.title
         FROM project_categories pc
         JOIN categories c ON c.category_id = pc.category_id
        WHERE pc.project_id = $1
        ORDER BY c.title`, [project.project_id]
    ),
    pool.query(
      `SELECT s.skill_id AS id, s.skill_name AS name
         FROM project_skills ps
         JOIN skills s ON s.skill_id = ps.skill_id
        WHERE ps.project_id = $1
        ORDER BY s.skill_name`, [project.project_id]
    ),
    pool.query(
      `SELECT count(*)::int AS n FROM project_messages
        WHERE project_id = $1 AND sender_id <> $2 AND read_at IS NULL`,
      [project.project_id, userId]
    ),
  ]);

  const myReview = reviews.rows.find((review) => Number(review.reviewer_id) === Number(userId));
  const perms = permissions(project, role);

  return {
    project: {
      id: Number(project.project_id),
      title: project.title,
      description: project.description,
      status: project.status,
      priceType: project.price_type,
      budget: Number(project.budget),
      deadline: project.deadline,
      createdAt: project.created_at,
      updatedAt: project.updated_at,
      completedAt: project.completed_at,
      agreedAmount: project.agreed_amount === null ? null : Number(project.agreed_amount),
      agreedDays: project.agreed_days,
      employer: person(project, 'employer', project.employer_id),
      freelancer: person(project, 'freelancer', project.freelancer_id),
      categories: categories.rows,
      skills: skills.rows,
    },
    proposal: proposal.rows[0] ? {
      id: Number(proposal.rows[0].id),
      proposedAmount: Number(proposal.rows[0].proposed_amount),
      coverLetter: proposal.rows[0].cover_letter,
      estimatedHours: proposal.rows[0].estimated_hours === null
        ? null : Number(proposal.rows[0].estimated_hours),
      estimatedDays: proposal.rows[0].estimated_days,
      createdAt: proposal.rows[0].created_at,
    } : null,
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
    submissions: submissions.rows.map((submission) => ({
      id: Number(submission.id),
      title: submission.title,
      description: submission.description,
      resultLink: submission.result_link,
      status: submission.status,
      reviewFeedback: submission.review_feedback,
      reviewedAt: submission.reviewed_at,
      reviewerName: submission.reviewer_first_name
        ? `${submission.reviewer_first_name} ${submission.reviewer_last_name}` : null,
      createdAt: submission.created_at,
    })),
    reviews: reviews.rows.map((review) => ({
      id: Number(review.id),
      reviewerId: Number(review.reviewer_id),
      revieweeId: Number(review.reviewee_id),
      reviewerName: `${review.first_name} ${review.last_name}`,
      rating: review.rating,
      comment: review.comment,
      createdAt: review.created_at,
    })),
    myReview: myReview ? {
      id: Number(myReview.id),
      rating: myReview.rating,
      comment: myReview.comment,
      createdAt: myReview.created_at,
    } : null,
    role,
    isEmployer,
    permissions: {
      ...perms,
      canReviewProject: perms.canReviewProject && !myReview,
    },
  };
}

module.exports = {
  participantProject,
  permissions,
  workspaceSnapshot,
};
