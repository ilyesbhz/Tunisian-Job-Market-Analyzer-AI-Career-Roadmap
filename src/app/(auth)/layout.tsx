import type { ReactNode } from "react";

import { BarChart3 } from "lucide-react";

import { Separator } from "@/components/ui/separator";
import { APP_CONFIG } from "@/config/app-config";

import { MarketPreview } from "./_components/market-preview";

// Login and signup stay static pages; the market snapshot is refreshed at most once an hour
export const revalidate = 3600;

export default function AuthLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <main>
      <div className="grid h-dvh justify-center p-2 lg:grid-cols-2">
        <div className="bg-primary text-primary-foreground relative order-2 hidden h-full min-h-0 flex-col gap-6 overflow-hidden rounded-3xl p-10 lg:flex">
          <div className="space-y-1">
            <BarChart3 className="size-10" />
            <h1 className="text-2xl font-medium">{APP_CONFIG.name}</h1>
            <p className="text-sm">Tunisian job market intelligence.</p>
          </div>

          <MarketPreview />

          <div className="mt-auto flex w-full justify-between">
            <div className="flex-1 space-y-1">
              <h2 className="font-medium">Explore opportunities</h2>
              <p className="text-sm">Browse job offers across sectors and cities, in Tunisia and abroad.</p>
            </div>
            <Separator orientation="vertical" className="mx-3 h-auto!" />
            <div className="flex-1 space-y-1">
              <h2 className="font-medium">Compare salaries</h2>
              <p className="text-sm">Every salary is converted to TND per month using daily exchange rates.</p>
            </div>
          </div>
        </div>
        <div className="relative order-1 flex h-full">{children}</div>
      </div>
    </main>
  );
}
