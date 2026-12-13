/** The brand's real page, streamed from Pod's browser. View only: nobody can click in it. */
export function LiveView({ url, name }: { url: string; name: string }) {
  return (
    <iframe
      className="live-view"
      src={url}
      title={`Live view of ${name}, read only`}
      sandbox="allow-scripts allow-same-origin"
    />
  );
}
