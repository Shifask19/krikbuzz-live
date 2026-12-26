import { useEffect, useState } from 'react';

export default function WicketAlert({ alert }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (alert) {
      setVisible(true);
      const t = setTimeout(() => setVisible(false), 4500);
      return () => clearTimeout(t);
    }
  }, [alert]);

  if (!visible || !alert) return null;

  return (
    <div className="wicket-alert" role="alert" aria-live="assertive">
      🏏 <strong>WICKET!</strong> {alert.batsman} is out ({alert.wicketType})
      <span className="wa-score">{alert.score}</span>
    </div>
  );
}
