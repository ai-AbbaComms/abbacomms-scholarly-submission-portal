export default function WorkspaceLoading() {
  return (
    <div className="skeleton-shell" aria-busy="true" aria-label="Loading workspace">
      <div className="skeleton-sidebar" />
      <div className="skeleton-main">
        <div className="skeleton-topbar" />
        <div className="skeleton-body">
          <div className="skeleton-kpis">
            <div className="skeleton-box h-96" />
            <div className="skeleton-box h-96" />
            <div className="skeleton-box h-96" />
          </div>
          <div className="skeleton-box h-320" />
        </div>
      </div>
    </div>
  );
}
