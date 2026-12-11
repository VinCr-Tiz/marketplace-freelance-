-- Assignment 05: project workspace, messaging, submissions and reviews.

BEGIN;

-- The selected freelancer and the agreed terms are stored on the project so
-- the workspace can be opened without guessing from proposals.
ALTER TABLE projects
    ADD COLUMN IF NOT EXISTS freelancer_id bigint REFERENCES users (user_id) ON DELETE RESTRICT,
    ADD COLUMN IF NOT EXISTS agreed_amount numeric(12, 2),
    ADD COLUMN IF NOT EXISTS agreed_days integer,
    ADD COLUMN IF NOT EXISTS completed_at timestamp with time zone;

ALTER TABLE projects
    DROP CONSTRAINT IF EXISTS projects_status_check;
ALTER TABLE projects
    ADD CONSTRAINT projects_status_check
    CHECK (status IN (
        'draft', 'open', 'in_progress', 'submitted',
        'revision_requested', 'completed', 'cancelled'
    ));

ALTER TABLE projects
    DROP CONSTRAINT IF EXISTS projects_agreed_amount_check;
ALTER TABLE projects
    ADD CONSTRAINT projects_agreed_amount_check
    CHECK (agreed_amount IS NULL OR agreed_amount > 0);

ALTER TABLE projects
    DROP CONSTRAINT IF EXISTS projects_agreed_days_check;
ALTER TABLE projects
    ADD CONSTRAINT projects_agreed_days_check
    CHECK (agreed_days IS NULL OR agreed_days > 0);

ALTER TABLE projects
    DROP CONSTRAINT IF EXISTS projects_distinct_parties_check;
ALTER TABLE projects
    ADD CONSTRAINT projects_distinct_parties_check
    CHECK (freelancer_id IS NULL OR freelancer_id <> employer_id);

-- Backfill projects that had an accepted proposal before this migration.
UPDATE projects p
   SET freelancer_id = pr.freelancer_id,
       agreed_amount = pr.proposed_amount,
       agreed_days = pr.estimated_days
  FROM proposals pr
 WHERE pr.project_id = p.project_id
   AND pr.status = 'accepted'
   AND p.freelancer_id IS NULL;

-- Project conversation. A read timestamp is enough because every message has
-- exactly one recipient (the other project participant).
CREATE TABLE IF NOT EXISTS project_messages (
    message_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    project_id bigint NOT NULL REFERENCES projects (project_id) ON DELETE CASCADE,
    sender_id bigint NOT NULL REFERENCES users (user_id) ON DELETE RESTRICT,
    body text NOT NULL,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    read_at timestamp with time zone
);

CREATE INDEX IF NOT EXISTS idx_project_messages_project_created
    ON project_messages (project_id, created_at);

CREATE INDEX IF NOT EXISTS idx_project_messages_unread
    ON project_messages (project_id, read_at)
    WHERE read_at IS NULL;

-- Every submission is a version. Revisions keep the previous rows so the full
-- delivery history remains available.
CREATE TABLE IF NOT EXISTS project_submissions (
    submission_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    project_id bigint NOT NULL REFERENCES projects (project_id) ON DELETE CASCADE,
    freelancer_id bigint NOT NULL REFERENCES users (user_id) ON DELETE RESTRICT,
    title varchar(200) NOT NULL,
    description text NOT NULL,
    result_link text NOT NULL,
    status varchar(20) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'approved', 'revision_requested')),
    review_feedback text,
    reviewed_by bigint REFERENCES users (user_id) ON DELETE RESTRICT,
    reviewed_at timestamp with time zone,
    created_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_project_submissions_project_created
    ON project_submissions (project_id, created_at);

-- One review per participant per project.
CREATE TABLE IF NOT EXISTS project_reviews (
    review_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    project_id bigint NOT NULL REFERENCES projects (project_id) ON DELETE CASCADE,
    reviewer_id bigint NOT NULL REFERENCES users (user_id) ON DELETE RESTRICT,
    reviewee_id bigint NOT NULL REFERENCES users (user_id) ON DELETE RESTRICT,
    rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment text NOT NULL,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT project_reviews_one_per_reviewer UNIQUE (project_id, reviewer_id),
    CONSTRAINT project_reviews_distinct_users CHECK (reviewer_id <> reviewee_id)
);

CREATE INDEX IF NOT EXISTS idx_project_reviews_reviewee
    ON project_reviews (reviewee_id, created_at DESC);

COMMIT;
