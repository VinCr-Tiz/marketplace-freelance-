import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api from './api';
import {
  Alert, BackLink, EmptyState, Loading, StatusBadge, TagList,
  formatAmount, formatDate, formatDateTime, statusLabel,
} from './ui';

const ratingOptions = [
  [5, '۵ - عالی'],
  [4, '۴ - خوب'],
  [3, '۳ - متوسط'],
  [2, '۲ - ضعیف'],
  [1, '۱ - خیلی ضعیف'],
];

function Stars({ rating }) {
  return (
    <span className="stars" aria-label={`امتیاز ${rating} از ۵`}>
      {'★'.repeat(rating)}{'☆'.repeat(5 - rating)}
    </span>
  );
}

function Workspace() {
  const { id } = useParams();
  const [workspace, setWorkspace] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [messageText, setMessageText] = useState('');
  const [messageBusy, setMessageBusy] = useState(false);
  const [submission, setSubmission] = useState({ title: '', description: '', link: '' });
  const [submissionBusy, setSubmissionBusy] = useState(false);
  const [revisionId, setRevisionId] = useState(null);
  const [revisionFeedback, setRevisionFeedback] = useState('');
  const [revisionBusy, setRevisionBusy] = useState(false);
  const [review, setReview] = useState({ rating: '5', comment: '' });
  const [reviewBusy, setReviewBusy] = useState(false);

  const loadWorkspace = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const data = await api.get(`/projects/${id}/workspace`);
      let snapshot = data.workspace;
      if (snapshot.unreadCount > 0) {
        api.post(`/projects/${id}/messages/read`).catch(() => {});
        snapshot = {
          ...snapshot,
          unreadCount: 0,
          messages: snapshot.messages.map((message) => (
            message.isMine ? message : { ...message, readAt: message.readAt || new Date().toISOString() }
          )),
        };
      }
      setWorkspace(snapshot);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [id]);

  useEffect(() => { loadWorkspace(); }, [loadWorkspace]);

  const activeProjectId = workspace?.project?.id;

  useEffect(() => {
    if (!activeProjectId) return undefined;
    const timer = setInterval(async () => {
      try {
        const data = await api.get(`/projects/${id}/messages`);
        if (data.unreadCount > 0) {
          api.post(`/projects/${id}/messages/read`).catch(() => {});
        }
        setWorkspace((current) => (current ? {
          ...current,
          messages: data.messages,
          unreadCount: 0,
        } : current));
      } catch {
        // Polling is best-effort; the visible page keeps working.
      }
    }, 8000);
    return () => clearInterval(timer);
  }, [id, activeProjectId]);

  async function sendMessage(event) {
    event.preventDefault();
    if (messageBusy) return;
    const body = messageText.trim();
    if (!body) return;
    setMessageBusy(true);
    setNotice('');
    try {
      const data = await api.post(`/projects/${id}/messages`, { body });
      setWorkspace((current) => (current ? {
        ...current,
        messages: [...current.messages, data.item],
      } : current));
      setMessageText('');
    } catch (err) {
      setError(err.message);
    } finally {
      setMessageBusy(false);
    }
  }

  async function submitWork(event) {
    event.preventDefault();
    if (submissionBusy) return;
    setSubmissionBusy(true);
    setNotice('');
    try {
      const data = await api.post(`/projects/${id}/submissions`, submission);
      setNotice(data.message);
      setSubmission({ title: '', description: '', link: '' });
      await loadWorkspace({ silent: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmissionBusy(false);
    }
  }

  async function reviewSubmission(submissionId, action) {
    if (revisionBusy) return;
    if (action === 'approve' && !window.confirm(
      'با تایید نهایی، پروژه تکمیل می‌شود و امکان ارسال اصلاح وجود نخواهد داشت. ادامه می‌دهید؟'
    )) return;
    const feedback = action === 'revision' ? revisionFeedback.trim() : '';
    if (action === 'revision' && feedback.length < 3) {
      setError('برای درخواست اصلاح، توضیحات خود را بنویسید');
      return;
    }
    setRevisionBusy(true);
    setNotice('');
    try {
      const data = await api.post(`/submissions/${submissionId}/review`, { action, feedback });
      setNotice(data.message);
      setRevisionId(null);
      setRevisionFeedback('');
      await loadWorkspace({ silent: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setRevisionBusy(false);
    }
  }

  async function submitReview(event) {
    event.preventDefault();
    if (reviewBusy) return;
    setReviewBusy(true);
    setNotice('');
    try {
      const data = await api.post(`/projects/${id}/reviews`, {
        rating: Number(review.rating),
        comment: review.comment,
      });
      setNotice(data.message);
      setReview({ rating: '5', comment: '' });
      await loadWorkspace({ silent: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setReviewBusy(false);
    }
  }

  if (loading) return <Loading label="در حال بارگذاری فضای کاری…" />;
  if (error && !workspace) return <><BackLink to="/workspaces" /><Alert message={error} /></>;
  if (!workspace) return null;

  const { project, proposal, permissions, role } = workspace;
  const agreedAmount = project.agreedAmount ?? proposal?.proposedAmount;
  const agreedTime = project.agreedDays
    ? `${project.agreedDays} روز`
    : proposal?.estimatedHours
      ? `${proposal.estimatedHours} ساعت`
      : '—';
  const pendingSubmission = workspace.submissions.find((item) => item.status === 'pending');

  return (
    <section>
      <BackLink to="/workspaces" />
      <div className="page-header workspace-header">
        <div>
          <h1>{project.title}</h1>
          <p>
            نقش شما: {role === 'employer' ? 'کارفرما' : 'فریلنسر'} — آخرین بروزرسانی: {formatDateTime(project.updatedAt)}
          </p>
        </div>
        <StatusBadge status={project.status} />
      </div>

      <Alert message={error} />
      <Alert message={notice} type="success" />

      <div className="workspace-grid">
        <div className="workspace-main">
          <section className="card workspace-section">
            <div className="section-title">
              <h2>پیام‌ها و گفتگو</h2>
              {workspace.unreadCount > 0 && (
                <span className="unread-chip">{workspace.unreadCount} خوانده‌نشده</span>
              )}
            </div>
            {workspace.messages.length === 0 ? (
              <EmptyState
                title="هنوز پیامی رد و بدل نشده است"
                message="برای هماهنگی کار، اولین پیام را ارسال کنید."
              />
            ) : (
              <div className="message-list">
                {workspace.messages.map((message) => (
                  <div className={`message ${message.isMine ? 'message-mine' : 'message-other'}`} key={message.id}>
                    <div className="message-head">
                      <strong>{message.senderName}</strong>
                      <span>{formatDateTime(message.createdAt)}</span>
                    </div>
                    <p>{message.body}</p>
                    {message.isMine && (
                      <span className="message-read">
                        {message.readAt ? 'خوانده شده' : 'ارسال شده'}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
            {permissions.canMessage ? (
              <form className="message-form" onSubmit={sendMessage}>
                <label className="sr-only" htmlFor="new-message">متن پیام</label>
                <textarea
                  id="new-message" maxLength={2000} value={messageText}
                  placeholder="پیام خود را بنویسید…"
                  onChange={(event) => setMessageText(event.target.value)}
                />
                <button className="btn btn-primary" type="submit"
                  disabled={messageBusy || !messageText.trim()}>
                  {messageBusy ? 'در حال ارسال…' : 'ارسال پیام'}
                </button>
              </form>
            ) : (
              <p className="muted">در وضعیت فعلی پروژه ارسال پیام ممکن نیست.</p>
            )}
          </section>

          <section className="card workspace-section">
            <div className="section-title">
              <h2>تحویل کار و تاریخچه</h2>
              <StatusBadge status={project.status} />
            </div>

            {permissions.canSubmit && (
              <form className="submission-form" onSubmit={submitWork}>
                <h3>ارسال نسخه جدید</h3>
                <div className="field">
                  <label htmlFor="submission-title">عنوان تحویل</label>
                  <input id="submission-title" maxLength={200} required
                    value={submission.title}
                    onChange={(event) => setSubmission((current) => ({ ...current, title: event.target.value }))} />
                </div>
                <div className="field">
                  <label htmlFor="submission-description">توضیحات کار انجام‌شده</label>
                  <textarea id="submission-description" maxLength={5000} required
                    value={submission.description}
                    onChange={(event) => setSubmission((current) => ({ ...current, description: event.target.value }))} />
                </div>
                <div className="field">
                  <label htmlFor="submission-link">لینک نتیجه کار</label>
                  <input id="submission-link" type="url" dir="ltr" placeholder="https://…" required
                    value={submission.link}
                    onChange={(event) => setSubmission((current) => ({ ...current, link: event.target.value }))} />
                  <span className="hint">لینک باید با http یا https شروع شود.</span>
                </div>
                <button className="btn btn-primary" type="submit" disabled={submissionBusy}>
                  {submissionBusy ? 'در حال ارسال…' : 'تحویل نتیجه کار'}
                </button>
              </form>
            )}

            {project.status === 'submitted' && role === 'freelancer' && (
              <p className="hint">نتیجه کار شما ارسال شده و در انتظار بررسی کارفرماست.</p>
            )}
            {project.status === 'revision_requested' && role === 'freelancer' && (
              <p className="hint">کارفرما درخواست اصلاح ثبت کرده است. نسخه جدید را ارسال کنید.</p>
            )}
            {project.status === 'completed' && (
              <p className="hint">پروژه تکمیل شده است و تاریخچه تحویل‌ها فقط قابل مشاهده است.</p>
            )}

            {workspace.submissions.length === 0 ? (
              <EmptyState
                title="هنوز تحویلی ثبت نشده است"
                message="نتیجه کار پس از آماده شدن در این بخش ثبت می‌شود."
              />
            ) : (
              <div className="submission-list">
                {workspace.submissions.map((item, index) => {
                  const version = workspace.submissions.length - index;
                  const isPending = item.id === pendingSubmission?.id;
                  return (
                    <article className="submission-item" key={item.id}>
                      <header>
                        <div>
                          <strong>نسخه {version}: {item.title}</strong>
                          <div className="muted">{formatDateTime(item.createdAt)}</div>
                        </div>
                        <StatusBadge status={item.status} />
                      </header>
                      <p className="submission-description">{item.description}</p>
                      <a href={item.resultLink} target="_blank" rel="noreferrer" dir="ltr">
                        {item.resultLink}
                      </a>
                      {item.reviewFeedback && (
                        <div className="feedback-box">
                          <strong>بازخورد کارفرما:</strong>
                          <p>{item.reviewFeedback}</p>
                        </div>
                      )}

                      {permissions.canReviewSubmission && isPending && (
                        <div className="review-actions">
                          <button className="btn btn-success btn-small" type="button"
                            disabled={revisionBusy}
                            onClick={() => reviewSubmission(item.id, 'approve')}>
                            تایید نهایی کار
                          </button>
                          <button className="btn btn-danger btn-small" type="button"
                            disabled={revisionBusy}
                            onClick={() => {
                              setRevisionId(item.id);
                              setRevisionFeedback('');
                            }}>
                            درخواست اصلاح
                          </button>
                        </div>
                      )}

                      {revisionId === item.id && (
                        <div className="revision-form">
                          <div className="field">
                            <label htmlFor={`revision-${item.id}`}>توضیحات درخواست اصلاح</label>
                            <textarea id={`revision-${item.id}`} maxLength={3000} required
                              value={revisionFeedback}
                              onChange={(event) => setRevisionFeedback(event.target.value)} />
                          </div>
                          <div className="actions">
                            <button className="btn btn-danger btn-small" type="button"
                              disabled={revisionBusy}
                              onClick={() => reviewSubmission(item.id, 'revision')}>
                              {revisionBusy ? 'در حال ثبت…' : 'ثبت درخواست اصلاح'}
                            </button>
                            <button className="btn btn-secondary btn-small" type="button"
                              onClick={() => { setRevisionId(null); setRevisionFeedback(''); }}>
                              انصراف
                            </button>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        <aside className="workspace-side">
          <section className="card workspace-section">
            <h2>اطلاعات پروژه</h2>
            <dl className="meta-list">
              <div><dt>مبلغ توافق</dt><dd>{formatAmount(agreedAmount)}</dd></div>
              <div><dt>زمان تخمینی</dt><dd>{agreedTime}</dd></div>
              <div><dt>نوع قیمت‌گذاری</dt><dd>{statusLabel(project.priceType)}</dd></div>
              <div><dt>مهلت پروژه</dt><dd>{formatDate(project.deadline)}</dd></div>
              <div><dt>وضعیت</dt><dd><StatusBadge status={project.status} /></dd></div>
              {project.completedAt && (
                <div><dt>تاریخ تکمیل</dt><dd>{formatDate(project.completedAt)}</dd></div>
              )}
            </dl>
            <div className="detail-section">
              <h3>دسته‌بندی‌ها</h3>
              <TagList items={project.categories} />
            </div>
            <div className="detail-section">
              <h3>مهارت‌ها</h3>
              <TagList items={project.skills} />
            </div>
            <p className="muted workspace-description">{project.description}</p>
          </section>

          <section className="card workspace-section">
            <h2>طرفین پروژه</h2>
            {project.employer && (
              <div className="person-card">
                <span className="role-chip">کارفرما</span>
                <strong>
                  <Link to={`/users/${project.employer.id}`}>
                    {project.employer.firstName} {project.employer.lastName}
                  </Link>
                </strong>
                {project.employer.professionalTitle && <span className="muted">{project.employer.professionalTitle}</span>}
                {project.employer.location && <span className="muted">{project.employer.location}</span>}
              </div>
            )}
            {project.freelancer && (
              <div className="person-card">
                <span className="role-chip">فریلنسر منتخب</span>
                <strong>
                  <Link to={`/users/${project.freelancer.id}`}>
                    {project.freelancer.firstName} {project.freelancer.lastName}
                  </Link>
                </strong>
                {project.freelancer.professionalTitle && <span className="muted">{project.freelancer.professionalTitle}</span>}
                {project.freelancer.location && <span className="muted">{project.freelancer.location}</span>}
              </div>
            )}
            {proposal?.coverLetter && (
              <div className="detail-section">
                <h3>پیشنهاد پذیرفته‌شده</h3>
                <p className="muted">{proposal.coverLetter}</p>
              </div>
            )}
          </section>

          <section className="card workspace-section">
            <h2>نظرات و امتیازات</h2>
            {project.status !== 'completed' && (
              <p className="hint">ثبت نظر و امتیاز فقط پس از تکمیل پروژه امکان‌پذیر است.</p>
            )}
            {workspace.reviews.length === 0 ? (
              <p className="muted">هنوز نظری برای این پروژه ثبت نشده است.</p>
            ) : (
              <div className="review-list">
                {workspace.reviews.map((item) => (
                  <article className="review-item" key={item.id}>
                    <header>
                      <strong>{item.reviewerName}</strong>
                      <Stars rating={item.rating} />
                    </header>
                    <p>{item.comment}</p>
                    <span className="muted">{formatDate(item.createdAt)}</span>
                  </article>
                ))}
              </div>
            )}

            {workspace.myReview ? (
              <p className="hint">شما نظر خود را برای این پروژه ثبت کرده‌اید.</p>
            ) : permissions.canReviewProject ? (
              <form className="review-form" onSubmit={submitReview}>
                <h3>ثبت نظر شما</h3>
                <div className="field">
                  <label htmlFor="review-rating">امتیاز</label>
                  <select id="review-rating" value={review.rating}
                    onChange={(event) => setReview((current) => ({ ...current, rating: event.target.value }))}>
                    {ratingOptions.map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="review-comment">متن نظر</label>
                  <textarea id="review-comment" maxLength={3000} required
                    value={review.comment}
                    onChange={(event) => setReview((current) => ({ ...current, comment: event.target.value }))} />
                </div>
                <button className="btn btn-primary" type="submit" disabled={reviewBusy}>
                  {reviewBusy ? 'در حال ثبت…' : 'ثبت نظر و امتیاز'}
                </button>
              </form>
            ) : null}
          </section>

          <Link className="btn btn-secondary" to={`/projects/${project.id}`}>مشاهده صفحه پروژه</Link>
        </aside>
      </div>
    </section>
  );
}

export default Workspace;
