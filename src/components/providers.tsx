'use client';

import * as React from 'react';
import { ThemeProvider as NextThemesProvider } from 'next-themes';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ConvexProvider, ConvexReactClient } from 'convex/react';

const convex = new ConvexReactClient(process.env.NEXT_PUBLIC_CONVEX_URL!);

export function Providers({ children, ...props }: React.ComponentProps<typeof NextThemesProvider>) {
    return (
        <ConvexProvider client={convex}>
            <NextThemesProvider {...props}>
                <TooltipProvider delayDuration={0}>
                    {children}
                </TooltipProvider>
            </NextThemesProvider>
        </ConvexProvider>
    );
}

