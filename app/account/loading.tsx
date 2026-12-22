export default function AccountLoading() {
  return (
    <div className="skeleton-shell" aria-busy="true" aria-label="Loading account">
      <div className="skeleton-sidebar" />
      <div className="skeleton-main">
        <div className="skeleton-topbar" />
        <div className="skeleton-body">
          <div className="skeleton-box h-320" />
        </div>
      </div>
    </div>
  );
}
