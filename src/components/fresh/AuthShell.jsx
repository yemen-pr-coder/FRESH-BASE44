import { BrandLogo } from "@/components/fresh/BrandLogo";

export function AuthShell({ children, title, subtitle }) {
  return (
    <div className="min-h-screen bg-background max-w-md mx-auto flex flex-col">
      <div className="bg-brand text-brand-foreground px-6 pt-[calc(env(safe-area-inset-top)+3rem)] pb-10 rounded-b-[2rem] shadow-md">
        <div className="mb-6">
          <BrandLogo size={42} showWordmark tone="light" />
        </div>
        {title && <h1 className="font-heading font-bold text-2xl">{title}</h1>}
        {subtitle && <p className="opacity-85 text-sm mt-1">{subtitle}</p>}
      </div>
      <div className="flex-1 px-6 py-6">{children}</div>
    </div>
  );
}