import { Link } from 'react-router-dom';
import { useAuth } from './AuthContext';

function Home() {
  const { user } = useAuth();

  return (
    <>
      <section className="hero">
        <h1>{user ? `خوش آمدید، ${user.firstName} ${user.lastName}` : 'بازار فریلنس'}</h1>
        <p>
          پروژه‌های فریلنسری را کشف کنید، پیشنهاد ارسال کنید، پیشنهادها را بپذیرید و کار را
          در فضای کاری مشترک تحویل دهید. پیام‌ها، تحویل‌ها و نظرات همگی در پایگاه داده ذخیره می‌شوند.
        </p>
        <div className="actions">
          <Link className="btn btn-primary" to="/projects">مشاهده پروژه‌ها</Link>
          {!user && <Link className="btn btn-secondary" to="/signup">ایجاد حساب کاربری</Link>}
          {user && !user.isAdmin && <Link className="btn btn-secondary" to="/projects/new">ثبت پروژه جدید</Link>}
        </div>
      </section>

      <div className="feature-grid">
        <section className="card feature-card">
          <h3>برای فریلنسرها</h3>
          <p>پروژه‌های باز را جست‌وجو و فیلتر کنید، پیشنهاد خود را ارسال کنید و وضعیت آن را دنبال نمایید.</p>
        </section>
        <section className="card feature-card">
          <h3>برای کارفرماها</h3>
          <p>پروژه خود را ثبت یا منتشر کنید و پیشنهادها را بررسی و در یک عملیات امن پذیرش نمایید.</p>
        </section>
        <section className="card feature-card">
          <h3>فضای کاری پروژه</h3>
          <p>پس از پذیرش پیشنهاد، کارفرما و فریلنسر در یک فضای خصوصی پیام می‌فرستند و وضعیت کار را دنبال می‌کنند.</p>
        </section>
        <section className="card feature-card">
          <h3>تحویل و اصلاح</h3>
          <p>فریلنسر نتیجه کار را با لینک تحویل می‌دهد و کارفرما آن را تایید می‌کند یا درخواست اصلاح ثبت می‌کند.</p>
        </section>
        <section className="card feature-card">
          <h3>نظر و امتیاز</h3>
          <p>پس از تکمیل پروژه، هر دو طرف یک نظر و امتیاز ۱ تا ۵ ثبت می‌کنند و میانگین امتیاز در پروفایل نمایش داده می‌شود.</p>
        </section>
      </div>
    </>
  );
}

export default Home;
