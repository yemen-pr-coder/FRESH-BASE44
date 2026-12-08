import { Leaf } from "lucide-react";

export function AuthShell({ children, title, subtitle }) {
  return (
    <div className="min-h-screen bg-background max-w-md mx-auto flex flex-col">
      <div className="bg-primary text-primary-foreground px-6 pt-[calc(env(safe-area-inset-top)+3rem)] pb-10 rounded-b-[2rem]">
        <div className="flex items-center gap-2 mb-6">
          <Leaf className="text-accent" size={28} />
          <span className="font-extrabold text-2xl">FRESH</span>
        </div>
        {title && <h1 className="font-bold text-2xl">{title}</h1>}
        {subtitle && <p className="opacity-90 text-sm mt-1">{subtitle}</p>}
      </div>
      <div className="flex-1 px-6 py-6">{children}</div>
    </div>
  );
}