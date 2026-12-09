import AuthGuard from "@/components/AuthGuard";
import Sidebar from "@/components/Sidebar";
import OnboardingGate from "@/components/OnboardingGate";
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGuard>
      <OnboardingGate>
        <div className="min-h-screen bg-slate-50 lg:flex">
          <Sidebar />
          <main className="w-full flex-1 px-5 pb-28 pt-24 sm:px-8 lg:px-10 lg:pb-10 lg:pt-9">
            {children}
          </main>
        </div>
      </OnboardingGate>
    </AuthGuard>
  );
}
