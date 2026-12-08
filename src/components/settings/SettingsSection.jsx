// Reusable, token-styled settings card used across the Settings Center.
export function SettingsSection({ title, description, action, children }) {
  return (
    <section className="bg-card border border-border rounded-2xl p-4">
      <div className="flex items-start justify-between gap-2 mb-3">
        <div>
          <h2 className="font-bold text-sm">{title}</h2>
          {description && (
            <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{description}</p>
          )}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}