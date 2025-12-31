# Freelance AI Chatbot

A Vercel-powered AI chatbot designed to help freelancers with workforce trends and visibility, leveraging **Next.js**, **Convex**, and the **Vercel AI SDK**.

## Features

- **AI Chat Interface**: Interactive chat powered by Vercel AI SDK.
- **RAG (Retrieval-Augmented Generation)**: Ingests and processes content for context-aware answers.
- **Web Scraping**: Built-in scripts to scrape and ingest external data sources (using Firecrawl).
- **Knowledge Graph**: Entity extraction and relationship mapping.
- **Modern UI**: Styled with Tailwind CSS and Radix UI components.

## Tech Stack

- **Framework**: [Next.js](https://nextjs.org) (App Router)
- **Database & Backend**: [Convex](https://convex.dev)
- **AI Integration**: [Vercel AI SDK](https://sdk.vercel.ai)
- **Styling**: Tailwind CSS, Radix UI
- **Deployment**: Vercel

## Prerequisites

- Node.js (v18+)
- Vercel Account
- Convex Account
- Firecrawl API Key (for ingestion features)

## Setup Instructions

1.  **Clone the repository:**
    ```bash
    git clone <repository-url>
    cd <project-directory>
    ```

2.  **Install details:**
    ```bash
    npm install
    ```

3.  **Environment Setup:**
    
    Copy the example environment file:
    ```bash
    cp .env.example .env.local
    ```
    
    Fill in your keys in `.env.local`:
    - `NEXT_PUBLIC_CONVEX_URL`: From your Convex dashboard.
    - `FIRECRAWL_API_KEY`: Required for scraping scripts.
    - `WORKFORCE_SESSION_COOKIE`: For authenticated scraping.

4.  **Start the Convex dev server:**
    In a separate terminal, run:
    ```bash
    npx convex dev
    ```

5.  **Run the development server:**
    ```bash
    npm run dev
    ```
    Open [http://localhost:3000](http://localhost:3000) with your browser.

## Scripts

- `npm run scrape`: Scrape data using Firecrawl.
- `npm run ingest`: Ingest local data into the vector database.
- `npx convex deploy`: Deploy Convex functions to production.

## Deployment

This project is optimized for deployment on Vercel.

See [Deployment Guide](./deployment_guide.md) for detailed CLI deployment instructions (including SSL troubleshooting).

1.  Push your code to GitHub.
2.  Import into Vercel.
3.  Set environment variables (`CONVEX_DEPLOY_KEY`, `NEXT_PUBLIC_CONVEX_URL`).
4.  Deploy!

## License

Private Repository.
