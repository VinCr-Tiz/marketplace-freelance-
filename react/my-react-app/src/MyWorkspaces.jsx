import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from './api';
import {
  Alert, EmptyState, Loading, StatusBadge, formatAmount, formatDate, statusLabel,
} from './ui';

function MyWorkspaces() {
  const [workspaces, setWorkspaces] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    api.get('/my/workspaces', { signal: controller.signal })
      .then((data) => {
        setWorkspaces(data.workspaces);
        setError('');
      })
      .catch((err) => {
        if (err.name !== 'AbortError') setError(err.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  return (
    <section>
      <div className="page-header">
        <h1>فضاهای کاری من</h1>
        <p>پروژه‌هایی که پس از پذیرش پیشنهاد، بین شما و طرف مقابل فعال شده‌اند.</p>
      </div>

      <Alert message={error} />
      {loading ? <Loading label="در حال بارگذاری فضاهای کاری…" /> : (
        workspaces.length === 0 ? (
          <EmptyState
            title="فضای کاری فعالی ندارید"
            message="پس از پذیرش یک پیشنهاد، فضای کاری پروژه در اینجا نمایش داده می‌شود."
            action={<Link className="btn btn-primary" to="/projects">مشاهده پروژه‌ها</Link>}
          />
        ) : (
          <div className="card-grid">
            {workspaces.map((workspace) => (
              <article className="card workspace-card" key={workspace.id}>
                <header>
                  <h3><Link to={`/workspaces/${workspace.id}`}>{workspace.title}</Link></h3>
                  <StatusBadge status={workspace.status} />
                </header>
                <div className="workspace-card-meta">
                  <span className="role-chip">
                    {workspace.role === 'employer' ? 'کارفرما' : 'فریلنسر'}
                  </span>
                  <span>طرف مقابل: {workspace.counterpartName}</span>
                  {workspace.unreadCount > 0 && (
                    <span className="unread-chip">{workspace.unreadCount} پیام خوانده‌نشده</span>
                  )}
                  {workspace.pendingSubmissions > 0 && (
                    <span className="pending-chip">تحویل در انتظار بررسی</span>
                  )}
                </div>
                <div className="meta-list">
                  <div>
                    <dt>مبلغ توافق</dt>
                    <dd>{formatAmount(workspace.agreedAmount)}</dd>
                  </div>
                  <div>
                    <dt>زمان تخمینی</dt>
                    <dd>{workspace.agreedDays ? `${workspace.agreedDays} روز` : '—'}</dd>
                  </div>
                  <div><dt>آخرین بروزرسانی</dt><dd>{formatDate(workspace.updatedAt)}</dd></div>
                  <div><dt>وضعیت</dt><dd>{statusLabel(workspace.status)}</dd></div>
                </div>
                <div className="actions">
                  <Link className="btn btn-primary btn-small" to={`/workspaces/${workspace.id}`}>
                    ورود به فضای کاری
                  </Link>
                  {workspace.canReview && (
                    <span className="muted">منتظر ثبت نظر شما</span>
                  )}
                </div>
              </article>
            ))}
          </div>
        )
      )}
    </section>
  );
}

export default MyWorkspaces;
