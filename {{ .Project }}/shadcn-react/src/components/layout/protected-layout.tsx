import { LayoutFrame } from './layout-frame';
import { ScreenLock } from '@/features/auth/components/screen-lock';
import KBar from '@/components/kbar';
import AppSidebar from '@/components/layout/app-sidebar';
import Header from '@/components/layout/header';
import { PageTabs } from '@/components/layout/page-tabs';
import { AppFooter } from '@/components/layout/app-footer';
import { InfobarProvider } from '@/components/ui/infobar';
import { SidebarInset } from '@/components/ui/sidebar';
import { DashboardGuard } from '@/features/auth/components/dashboard-guard';
import { cookies } from 'next/headers';

export async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  const defaultOpen = cookieStore.get('sidebar_state')?.value !== 'false';

  return (
    <DashboardGuard>
      <ScreenLock>
        <LayoutFrame defaultSidebarOpen={defaultOpen}>
          <KBar>
            <a
              href='#main-content'
              className='bg-background ring-ring sr-only rounded-md px-3 py-2 text-sm font-medium shadow focus:not-sr-only focus:absolute focus:top-2 focus:start-2 focus:z-50 focus:ring-2'
            >
              Skip to content
            </a>
            <AppSidebar />
            <SidebarInset id='main-content' tabIndex={-1} className='min-w-0 scroll-mt-16'>
              <Header />
              <PageTabs />
              <InfobarProvider defaultOpen={false} className='flex-col'>
                {children}
                <AppFooter className='mt-auto' />
              </InfobarProvider>
            </SidebarInset>
          </KBar>
        </LayoutFrame>
      </ScreenLock>
    </DashboardGuard>
  );
}
