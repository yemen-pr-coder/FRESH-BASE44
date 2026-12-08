import { ErrorState } from "@/components/shared/ErrorState";

// Route-level error UI: keeps the header/nav in place and offers a retry that
// re-runs the route loader.
export function PageError({ error, reset }) {
  return (
    <div className="mx-auto w-full max-w-content px-4 py-10 md:px-6">
      <ErrorState
        title="تعذّر تحميل الصفحة"
        message={error?.message || "حدث خطأ غير متوقع. حاول مرة أخرى."}
        onRetry={reset}
      />
    </div>
  );
}