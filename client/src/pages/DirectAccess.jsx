import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { ErrorNote, Spinner } from '../components/ui.jsx';
import { SITE_NAME, gmailUrl, whatsappUrl } from '../site.js';

export default function DirectAccess() {
  const { key } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;

    api(`/access/${encodeURIComponent(key)}`)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      });

    return () => {
      cancelled = true;
    };
  }, [key]);

  if (!data) {
    return error ? (
      <main className="page-narrow">
        <ErrorNote>{error}</ErrorNote>
        <Link to="/">Back to home</Link>
      </main>
    ) : (
      <Spinner />
    );
  }

  const subject = `Your ${SITE_NAME} eBook: ${data.product_title}`;
  const body = `Open your eBook and video lessons here:\n${window.location.href}`;

  return (
    <main className="page-narrow">
      <p className="eyebrow eyebrow-success">Payment confirmed</p>
      <h1>Thank you!</h1>
      <p>Your copy of {data.product_title} is ready.</p>

      <section className="access">
        {data.has_pdf && (
          <a
            className="btn btn-primary btn-block"
            href={`/api/access/${encodeURIComponent(key)}/download`}
          >
            Download PDF
          </a>
        )}
        {data.videos.length > 0 && (
          <>
            <h2>Video lessons</h2>
            <ol className="lessons">
              {data.videos.map((video) => (
                <li key={video.url}>
                  <a href={video.url} target="_blank" rel="noreferrer">
                    {video.title}
                  </a>
                </li>
              ))}
            </ol>
          </>
        )}
        {!data.has_pdf && data.videos.length === 0 && (
          <p className="note">Your content is being prepared and will appear on this page.</p>
        )}
      </section>

      <section className="keep">
        <h2>Keep your link</h2>
        <p>Send this page to yourself so you can come back to it any time.</p>
        <div className="share">
          <a className="btn btn-quiet" href={whatsappUrl(body)} target="_blank" rel="noreferrer">
            WhatsApp
          </a>
          <a
            className="btn btn-quiet"
            href={gmailUrl('', subject, body)}
            target="_blank"
            rel="noreferrer"
          >
            Gmail
          </a>
        </div>
      </section>

      <p className="note">
        This is your private link to the eBook and lessons, so please don't share it with anyone
        else.
      </p>
    </main>
  );
}
