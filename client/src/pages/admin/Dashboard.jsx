import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, formatPrice } from '../../api.js';
import { ErrorNote, Spinner } from '../../components/ui.jsx';

export default function Dashboard() {
  const [stats, setStats] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/admin/stats').then(setStats).catch((err) => setError(err.message));
  }, []);

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!stats) return <Spinner />;

  const tiles = [
    ['Total Orders', stats.total_orders],
    ['Successful Sales', stats.successful_sales],
    ['Total Revenue', formatPrice(stats.revenue)],
    ['Pending Payments', stats.pending_payments],
  ];

  const { meta } = stats;
  const warnings = [
    !meta.pixel && 'No Pixel ID is saved, so Facebook sees no visitors or sales.',
    meta.pixel &&
      !meta.server_events &&
      'Purchases are only reported by the buyer’s browser, and most buyers never return from UddoktaPay. Add a Conversions API token so every sale reaches Facebook.',
    meta.test_mode &&
      'A test event code is saved: purchases go only to Test events and do not help your ads. Clear it before the campaign.',
    meta.server_events &&
      meta.unsent_purchases > 0 &&
      `${meta.unsent_purchases} paid order(s) have not reached Facebook. Open them in Orders and press “Send purchase to Facebook”.`,
  ].filter(Boolean);

  return (
    <>
      <h1>Dashboard</h1>
      <div className="card tracking">
        <h2>Facebook tracking</h2>
        {warnings.length ? (
          <ul>
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        ) : (
          <p className="saved">Visitors, checkouts and every purchase are reaching Facebook.</p>
        )}
        <Link to="/admin/settings">Pixel settings</Link>
      </div>
      <div className="stats">
        {tiles.map(([label, value]) => (
          <div className="stat" key={label}>
            <p className="stat-label">{label}</p>
            <p className="stat-value">{value}</p>
          </div>
        ))}
      </div>
    </>
  );
}
