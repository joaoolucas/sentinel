"use client";

import { useEffect } from "react";

export default function ErrorPage({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <div className="page">
      <div className="failed">
        <h1>This page stopped working</h1>
        <p className="lead">The error is on our side. Loading the page again often fixes it.</p>
        <p><button type="button" className="button" onClick={() => retry()}>Load again</button></p>
        {error.digest && <p className="data soft">Error {error.digest}</p>}
      </div>
    </div>
  );
}
