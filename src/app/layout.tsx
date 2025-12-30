import type { Metadata } from 'next';
import './globals.css';
import { Providers } from '@/components/providers';

export const metadata: Metadata = {
    title: 'Freelance Advisor - AI-Powered Freelance Knowledge Hub',
    description:
        'Get expert advice on freelancing, rates, clients, contracts, and building your independent career. Powered by knowledge from Workforce 3.0.',
    keywords: [
        'freelance',
        'freelancing',
        'gig economy',
        'independent contractor',
        'freelance rates',
        'freelance contracts',
    ],
};

export default function RootLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    return (
        <html lang="en" suppressHydrationWarning>
            <head>
                <link
                    href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap"
                    rel="stylesheet"
                />
            </head>
            <body suppressHydrationWarning>
                <Providers
                    attribute="class"
                    defaultTheme="dark"
                    enableSystem
                    disableTransitionOnChange
                >
                    {children}
                </Providers>
            </body>
        </html>
    );
}
