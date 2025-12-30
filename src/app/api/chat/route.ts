import { streamText, convertToModelMessages, stepCountIs } from 'ai';
import { google } from '@ai-sdk/google';
import { retrieveContext, buildRAGPrompt, FreelanceDocument } from '@/lib/rag';
import { visibilityTools, VISIBILITY_TOOLS_PROMPT } from '@/lib/visibility-tools';
import { freelanceTools, FREELANCE_TOOLS_PROMPT } from '@/lib/freelance-tools';
import { knowledgeGraphTools, KG_TOOLS_PROMPT } from '@/lib/kg-tools';

export const maxDuration = 60;

// Citation interface for structured data
export interface Citation {
    title: string;
    url: string;
}

export async function POST(req: Request) {
    try {
        const { messages }: { messages: any[] } = await req.json();

        // Get the latest user message for RAG retrieval
        const lastUserMessage = messages.filter((m) => m.role === 'user').pop();

        if (!lastUserMessage) {
            return new Response('No user message found', { status: 400 });
        }

        // Get text content from message (handle multiple formats)
        let messageContent = '';

        // Format 1: content is a string (legacy)
        if (typeof lastUserMessage.content === 'string') {
            messageContent = lastUserMessage.content;
        }
        // Format 2: content is an array of parts
        else if (Array.isArray(lastUserMessage.content)) {
            messageContent = lastUserMessage.content
                .filter((p: any) => p.type === 'text')
                .map((p: any) => p.text)
                .join('');
        }
        // Format 3: parts array (new AI SDK format)
        else if (Array.isArray(lastUserMessage.parts)) {
            messageContent = lastUserMessage.parts
                .filter((p: any) => p.type === 'text')
                .map((p: any) => p.text)
                .join('');
        }

        // Ensure we have content for the query
        if (!messageContent.trim()) {
            console.error('Could not extract message content:', lastUserMessage);
            return new Response('Could not extract message content', { status: 400 });
        }

        // Retrieve relevant context using RAG
        const { documents, formattedContext } = await retrieveContext(
            messageContent,
            10
        );

        // Build the system prompt with RAG context, visibility tools, AND freelance tools
        const ragPrompt = buildRAGPrompt(formattedContext);
        const systemPrompt = `${ragPrompt}

---

${VISIBILITY_TOOLS_PROMPT}

---

${FREELANCE_TOOLS_PROMPT}

---

${KG_TOOLS_PROMPT}

---

## Web Search & URL Analysis

You have access to **Google Search** and **URL Context** tools:

### Google Search (\`google_search\`)
- Search the web for real-time information about freelance rates, market trends, current events
- Use when the user asks about current market conditions, latest news, or trending topics
- Provides sources and citations for the information

### URL Context (\`url_context\`)
- Analyze specific URLs mentioned by the user
- Use when the user shares a link and asks questions about it
- Great for reviewing contracts, proposals, or articles

**When to use Search:**
- "What are the current rates for React developers?"
- "What's happening in the freelance market?"
- "Find me information about pricing strategies"
`;

        // Extract structured citations for the response
        const citations: Citation[] = documents.map((doc: FreelanceDocument) => ({
            title: doc.title,
            url: doc.url,
        }));

        // Combine all tools including Google's built-in tools
        // Google Search: Enables real-time web search for current events and market data
        // URL Context: Allows analyzing specific URLs mentioned in prompts
        const allTools = {
            // Custom freelance and visibility tools
            ...visibilityTools,
            ...freelanceTools,
            ...knowledgeGraphTools,
            // Google's built-in tools for web search and URL analysis
            google_search: google.tools.googleSearch({}),
            url_context: google.tools.urlContext({}),
        };

        // Use Google Gemini with all tools
        const result = streamText({
            model: google('gemini-2.5-flash'),
            system: systemPrompt,
            messages: await convertToModelMessages(messages),
            tools: allTools,
            stopWhen: stepCountIs(10), // Allow multiple tool calls including search
        });

        // Return streaming response with citations in message metadata
        return result.toUIMessageStreamResponse({
            messageMetadata: ({ part }) => {
                // Send citations at the start of the message
                if (part.type === 'start') {
                    return {
                        citations: citations,
                        createdAt: Date.now(),
                    };
                }
                // Also include at finish for completeness
                if (part.type === 'finish') {
                    return {
                        citations: citations,
                        model: 'gemini-2.5-flash',
                    };
                }
            },
        });
    } catch (error) {
        console.error('Chat API error:', error);
        return new Response(
            JSON.stringify({ error: 'Failed to process chat request' }),
            { status: 500, headers: { 'Content-Type': 'application/json' } }
        );
    }
}

