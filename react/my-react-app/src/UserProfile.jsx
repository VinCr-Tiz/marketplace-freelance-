import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import api from './api';
import {
  Alert, BackLink, Loading, TagList, formatDate,
} from './ui';

function Stars({ rating }) {
  const rounded = Math.round(Number(rating) || 0);
  return (
    <span className="stars" aria-label={`امتیاز ${rating} از ۵`}>
      {'★'.repeat(rounded)}{'☆'.repeat(5 - rounded)}
    </span>
  );
}

function UserProfile() {
  const { id } = useParams();
  const [user, setUser] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [summary, setSummary] = useState({ averageRating: 0, reviewCount: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      api.get(`/users/${id}`, { signal: controller.signal }),
      api.get(`/users/${id}/reviews`, { signal: controller.signal }),
    ])
      .then(([profileData, reviewData]) => {
        setUser(profileData.user);
        setReviews(reviewData.reviews);
        setSummary({
          averageRating: reviewData.averageRating,
          reviewCount: reviewData.reviewCount,
        });
      })
      .catch((err) => {
        if (err.name !== 'AbortError') setError(err.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [id]);

  if (loading) return <Loading label="در حال بارگذاری پروفایل…" />;
  if (error) return <><BackLink to="/projects" /><Alert message={error} /></>;
  if (!user) return null;

  return (
    <section>
      <BackLink to="/projects" />
      <div className="detail-grid">
        <div className="card page-card">
          <div className="page-header">
            <h1>{user.firstName} {user.lastName}</h1>
            {user.professionalTitle && <p>{user.professionalTitle}</p>}
          </div>
          <div className="profile-rating-summary">
            <div>
              <strong>{summary.averageRating ? summary.averageRating.toFixed(1) : '—'}</strong>
              <Stars rating={summary.averageRating} />
              <span className="muted">از {summary.reviewCount} نظر</span>
            </div>
            <div>
              <strong>{user.completedProjects}</strong>
              <span className="muted">پروژه تکمیل‌شده</span>
            </div>
          </div>
          {user.bio && <p className="workspace-description">{user.bio}</p>}
          {user.location && <p className="muted">محل سکونت: {user.location}</p>}
          <div className="detail-section">
            <h2>مهارت‌ها</h2>
            <TagList items={user.skills} />
          </div>
        </div>

        <aside className="card">
          <h2>نظرات دریافتی</h2>
          {reviews.length === 0 ? (
            <p className="muted">هنوز نظری برای این کاربر ثبت نشده است.</p>
          ) : (
            <div className="review-list">
              {reviews.map((item) => (
                <article className="review-item" key={item.id}>
                  <header>
                    <strong>{item.reviewer.name}</strong>
                    <Stars rating={item.rating} />
                  </header>
                  <p>{item.comment}</p>
                  <span className="muted">{item.project.title} — {formatDate(item.createdAt)}</span>
                </article>
              ))}
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}

export default UserProfile;
