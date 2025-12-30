'use client';

import { useChat, type UIMessage } from '@ai-sdk/react';
import { useState, useCallback, useEffect, useRef } from 'react';
import {
    Conversation,
    ConversationContent,
    ConversationEmptyState,
    ConversationScrollButton,
} from '@/components/ai-elements/conversation';
import {
    Message,
    MessageContent,
    MessageResponse,
    MessageActions,
    MessageAction,
} from '@/components/ai-elements/message';
import {
    PromptInput,
    PromptInputTextarea,
    PromptInputTools,
    PromptInputFooter,
    PromptInputActionMenu,
    PromptInputActionMenuTrigger,
    PromptInputActionMenuContent,
    PromptInputActionAddAttachments,
    PromptInputAttachments,
    PromptInputAttachment,
} from '@/components/ai-elements/prompt-input';
import { Suggestions, Suggestion } from '@/components/ai-elements/suggestion';
import { Loader } from '@/components/ai-elements/loader';
import { Sources, SourcesTrigger, SourcesContent, Source } from '@/components/ai-elements/sources';
import {
    ChainOfThought,
    ChainOfThoughtHeader,
    ChainOfThoughtContent,
    ChainOfThoughtStep,
    ChainOfThoughtSearchResults,
    ChainOfThoughtSearchResult,
} from '@/components/ai-elements/chain-of-thought';
import {
    InlineCitation,
    InlineCitationText,
    InlineCitationCard,
    InlineCitationCardTrigger,
    InlineCitationCardBody,
    InlineCitationSource,
} from '@/components/ai-elements/inline-citation';
import {
    Context,
    ContextTrigger,
    ContextContent,
    ContextContentHeader,
    ContextContentBody,
    ContextInputUsage,
    ContextOutputUsage,
} from '@/components/ai-elements/context';
import { Shimmer } from '@/components/ai-elements/shimmer';
import { Check, Copy, RefreshCw, Sparkles, BookOpen, Search, FileText, Zap, Calculator, Briefcase } from 'lucide-react';
import { DefaultChatTransport } from 'ai';
import { usePersistedChat, PersistedMessage } from '@/hooks/use-persisted-chat';
import { Id } from '../../convex/_generated/dataModel';

// Citation interface matching the API
interface Citation {
    title: string;
    url: string;
}

// Message metadata interface
interface MessageMetadata {
    citations?: Citation[];
    createdAt?: number;
    model?: string;
}

// Custom UIMessage type with metadata
type CustomUIMessage = UIMessage & {
    metadata?: MessageMetadata;
};

// Props for ChatInterface
interface ChatInterfaceProps {
    chatId?: Id<"chats"> | null;
    onChatCreated?: (chatId: Id<"chats">) => void;
}

export function ChatInterface({ chatId, onChatCreated }: ChatInterfaceProps = {}) {
    const [input, setInput] = useState('');
    const [copiedId, setCopiedId] = useState<string | null>(null);
    const [tokenUsage, setTokenUsage] = useState({ inputTokens: 0, outputTokens: 0 });
    const [showChainOfThought, setShowChainOfThought] = useState(false);
    const lastPersistedMessageCount = useRef(0);
    const isFirstMessage = useRef(true);

    // Persisted chat hook
    const {
        addMessage,
        autoGenerateTitle,
        messages: persistedMessages,
        ensureChat,
        currentChatId
    } = usePersistedChat({
        chatId,
        onChatCreated,
    });

    const { messages, sendMessage, status, setMessages } = useChat<CustomUIMessage>({
        transport: new DefaultChatTransport({
            api: '/api/chat',
        }),
    });

    // Load persisted messages when chatId or persistedMessages changes
    // Use persistedMessages length as a stable dependency
    const persistedMessagesLength = persistedMessages?.length ?? 0;
    const persistedMessagesLoaded = persistedMessages !== undefined;

    useEffect(() => {
        // If persistedMessages is still loading, wait
        if (!persistedMessagesLoaded) {
            return;
        }

        // Always sync messages when chatId or persistedMessages changes
        if (chatId && persistedMessages && persistedMessages.length > 0) {
            // Convert persisted messages to UI format
            const uiMessages: CustomUIMessage[] = persistedMessages.map((msg: PersistedMessage) => ({
                id: msg._id,
                role: msg.role as 'user' | 'assistant',
                parts: [{ type: 'text' as const, text: msg.content }],
                metadata: msg.metadata,
            }));
            setMessages(uiMessages);
            lastPersistedMessageCount.current = uiMessages.length;
            isFirstMessage.current = false;
        } else {
            // New chat or existing chat with no messages - clear UI messages
            setMessages([]);
            lastPersistedMessageCount.current = 0;
            isFirstMessage.current = true;
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [chatId, persistedMessagesLoaded, persistedMessagesLength]);

    // Persist new messages when they're added (only when message count increases and not streaming)
    const messagesLengthRef = useRef(0);
    useEffect(() => {
        // Skip if streaming or no new messages
        if (status === 'streaming' || messages.length <= messagesLengthRef.current) {
            return;
        }

        const persistNewMessages = async () => {
            const newMessages = messages.slice(lastPersistedMessageCount.current);

            for (const msg of newMessages) {
                const textContent = msg.parts
                    .filter((p): p is { type: 'text'; text: string } => p.type === 'text')
                    .map(p => p.text)
                    .join('');

                if (textContent.trim()) {
                    // Strip createdAt from metadata as it's not in the Convex validator
                    const rawMetadata = (msg as CustomUIMessage).metadata;
                    const cleanMetadata = rawMetadata ? {
                        citations: rawMetadata.citations,
                        model: rawMetadata.model,
                    } : undefined;
                    // addMessage returns the chatId used
                    const { chatId: usedChatId } = await addMessage(
                        msg.role as 'user' | 'assistant',
                        textContent,
                        cleanMetadata
                    );

                    // Auto-generate title from first user message
                    if (isFirstMessage.current && msg.role === 'user') {
                        await autoGenerateTitle(usedChatId, textContent);
                        isFirstMessage.current = false;
                    }
                }
            }

            lastPersistedMessageCount.current = messages.length;
            messagesLengthRef.current = messages.length;
        };

        persistNewMessages();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [messages.length, status]);

    // Estimate token count (rough approximation: ~4 chars per token)
    const estimateTokens = useCallback((text: string) => Math.ceil(text.length / 4), []);

    // Track token usage when messages change
    const totalInputTokens = messages
        .filter(m => m.role === 'user')
        .reduce((acc, m) => acc + estimateTokens(m.parts.filter((p): p is { type: 'text'; text: string } => p.type === 'text').map(p => p.text).join('')), 0);
    const totalOutputTokens = messages
        .filter(m => m.role === 'assistant')
        .reduce((acc, m) => acc + estimateTokens(m.parts.filter((p): p is { type: 'text'; text: string } => p.type === 'text').map(p => p.text).join('')), 0);

    const suggestions = [
        {
            label: 'Rate Calculator',
            prompt: 'How do I calculate my freelance hourly rate based on my desired annual income?',
            icon: <Calculator className="size-4 text-blue-500" />,
        },
        {
            label: 'Draft Contract',
            prompt: 'Draft a standard freelance service agreement for a web development project.',
            icon: <FileText className="size-4 text-purple-500" />,
        },
        {
            label: 'Find Clients',
            prompt: 'What are the best strategies and platforms to find high-paying freelance clients in 2024?',
            icon: <Search className="size-4 text-emerald-500" />,
        },
        {
            label: 'Tax Guide',
            prompt: 'Explain the estimated tax payments for freelancers in the US.',
            icon: <Briefcase className="size-4 text-amber-500" />,
        },
    ];

    const handleSuggestionClick = useCallback((prompt: string) => {
        sendMessage({ text: prompt });
    }, [sendMessage]);

    const handleSubmit = useCallback(() => {
        if (input.trim()) {
            sendMessage({ text: input });
            setInput('');
        }
    }, [input, sendMessage]);

    const handleCopy = useCallback(async (messageId: string, content: string) => {
        await navigator.clipboard.writeText(content);
        setCopiedId(messageId);
        setTimeout(() => setCopiedId(null), 2000);
    }, []);

    // Helper to get text content from message parts
    const getMessageText = (message: typeof messages[0]) => {
        return message.parts
            .filter((part): part is { type: 'text'; text: string } => part.type === 'text')
            .map(part => part.text)
            .join('');
    };

    // Helper to get citations from message metadata
    const getMessageCitations = (message: typeof messages[0]): Citation[] => {
        // Access metadata from the message (may be attached by AI SDK)
        const metadata = (message as any).metadata as MessageMetadata | undefined;
        return metadata?.citations || [];
    };

    const isStreaming = status === 'streaming';

    return (
        <div className="flex h-[calc(100vh-80px)] flex-col gap-4 max-w-4xl mx-auto w-full p-4">
            <Conversation className="flex-1 overflow-hidden bg-gradient-to-b from-background/80 to-background/40 border border-border/50 rounded-2xl backdrop-blur-xl shadow-2xl shadow-primary/5">
                <ConversationContent className="p-6 space-y-6">
                    {messages.length === 0 ? (
                        <div className="flex flex-col items-center justify-center h-full space-y-8 animate-in fade-in zoom-in-95 duration-500">
                            <ConversationEmptyState
                                title="Welcome to Freelance Advisor"
                                description="Ask me anything about freelancing, gig work, or independent contracting."
                                icon={
                                    <div className="relative">
                                        <div className="text-5xl mb-4 animate-bounce">🚀</div>
                                        <div className="absolute -inset-4 bg-gradient-to-r from-indigo-500/20 via-purple-500/20 to-pink-500/20 rounded-full blur-xl" />
                                    </div>
                                }
                                className="bg-transparent border-none shadow-none text-center"
                            />

                            {/* Premium Suggestions */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-w-2xl w-full px-4">
                                {suggestions.map((item) => (
                                    <Suggestion
                                        key={item.label}
                                        suggestion={item.prompt}
                                        onClick={handleSuggestionClick}
                                        variant="outline"
                                        className="h-auto py-3 px-4 justify-start gap-4 bg-secondary/30 hover:bg-secondary/60 border-border/50 hover:border-primary/50 text-foreground/80 hover:text-foreground transition-all duration-300 hover:scale-[1.02] hover:shadow-lg hover:shadow-primary/5 group"
                                    >
                                        <div className="flex items-center justify-center size-8 rounded-full bg-background/50 group-hover:bg-background border border-border/50 transition-colors shrink-0">
                                            {item.icon}
                                        </div>
                                        <div className="flex flex-col items-start gap-1 overflow-hidden">
                                            <span className="font-semibold text-sm">{item.label}</span>
                                            <span className="text-xs text-muted-foreground truncate w-full opacity-70 group-hover:opacity-100 transition-opacity">
                                                {item.prompt}
                                            </span>
                                        </div>
                                    </Suggestion>
                                ))}
                            </div>
                        </div>
                    ) : (
                        <>
                            {messages.map((message, index) => {
                                const textContent = getMessageText(message);
                                const citations = getMessageCitations(message);

                                return (
                                    <div key={message.id} className="group animate-in fade-in slide-in-from-bottom-3 duration-300" style={{ animationDelay: `${index * 50}ms` }}>
                                        <Message from={message.role}>
                                            <div className={`flex items-start gap-4 ${message.role === 'user' ? 'flex-row-reverse' : ''}`}>
                                                {/* Avatar */}
                                                <div className={`size-10 rounded-xl flex items-center justify-center shrink-0 shadow-lg ${message.role === 'user'
                                                    ? 'bg-gradient-to-br from-indigo-500 to-purple-600 text-white'
                                                    : 'bg-gradient-to-br from-slate-700 to-slate-800 text-white border border-border/50'
                                                    }`}>
                                                    {message.role === 'user' ? '👤' : <Sparkles className="size-5" />}
                                                </div>

                                                {/* Message Bubble + Citations */}
                                                <div className={`flex flex-col gap-3 min-w-0 max-w-[80%]`}>
                                                    <MessageContent className={`rounded-2xl px-5 py-4 shadow-lg ${message.role === 'user'
                                                        ? 'bg-gradient-to-br from-indigo-500 to-purple-600 text-white rounded-tr-sm'
                                                        : 'bg-secondary/50 text-foreground border border-border/50 rounded-tl-sm backdrop-blur-sm'
                                                        }`}>
                                                        {message.role === 'assistant' ? (
                                                            <MessageResponse className="prose prose-invert prose-sm max-w-none">
                                                                {textContent}
                                                            </MessageResponse>
                                                        ) : (
                                                            <span className="whitespace-pre-wrap">{textContent}</span>
                                                        )}
                                                    </MessageContent>

                                                    {/* Enhanced Citations with ChainOfThought & InlineCitation */}
                                                    {message.role === 'assistant' && citations.length > 0 && (
                                                        <ChainOfThought defaultOpen={false} className="mt-3 ml-1">
                                                            <ChainOfThoughtHeader className="text-xs text-muted-foreground hover:text-foreground">
                                                                <Search className="size-3.5 mr-1" />
                                                                Found {citations.length} source{citations.length > 1 ? 's' : ''} from Workforce 3.0
                                                            </ChainOfThoughtHeader>
                                                            <ChainOfThoughtContent className="space-y-2 pl-6">
                                                                <ChainOfThoughtStep
                                                                    icon={Search}
                                                                    label="Searching knowledge base..."
                                                                    status="complete"
                                                                />
                                                                <ChainOfThoughtStep
                                                                    icon={FileText}
                                                                    label="Retrieved relevant documents"
                                                                    status="complete"
                                                                >
                                                                    <ChainOfThoughtSearchResults className="mt-2">
                                                                        {citations.map((citation, idx) => (
                                                                            <InlineCitation key={idx}>
                                                                                <InlineCitationCard>
                                                                                    <InlineCitationCardTrigger sources={[citation.url]}>
                                                                                        <ChainOfThoughtSearchResult className="cursor-pointer hover:bg-primary/10">
                                                                                            <FileText className="size-3" />
                                                                                            {citation.title.length > 25
                                                                                                ? `${citation.title.slice(0, 25)}...`
                                                                                                : citation.title}
                                                                                        </ChainOfThoughtSearchResult>
                                                                                    </InlineCitationCardTrigger>
                                                                                    <InlineCitationCardBody className="p-4">
                                                                                        <InlineCitationSource
                                                                                            title={citation.title}
                                                                                            url={citation.url}
                                                                                            description="Content from Workforce 3.0 knowledge base"
                                                                                        />
                                                                                    </InlineCitationCardBody>
                                                                                </InlineCitationCard>
                                                                            </InlineCitation>
                                                                        ))}
                                                                    </ChainOfThoughtSearchResults>
                                                                </ChainOfThoughtStep>
                                                                <ChainOfThoughtStep
                                                                    icon={Zap}
                                                                    label="Generated response using context"
                                                                    status="complete"
                                                                />
                                                            </ChainOfThoughtContent>
                                                        </ChainOfThought>
                                                    )}

                                                    {/* Actions for Assistant Messages */}
                                                    {message.role === 'assistant' && textContent && (
                                                        <MessageActions className="flex gap-1 ml-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                                            <MessageAction
                                                                tooltip={copiedId === message.id ? "Copied!" : "Copy message"}
                                                                onClick={() => handleCopy(message.id, textContent)}
                                                                className="size-8 rounded-lg hover:bg-secondary/80"
                                                            >
                                                                {copiedId === message.id ? (
                                                                    <Check className="size-4 text-emerald-500" />
                                                                ) : (
                                                                    <Copy className="size-4" />
                                                                )}
                                                            </MessageAction>
                                                            {index === messages.length - 1 && (
                                                                <MessageAction
                                                                    tooltip="Regenerate response"
                                                                    onClick={() => {/* reload functionality would go here */ }}
                                                                    className="size-8 rounded-lg hover:bg-secondary/80"
                                                                >
                                                                    <RefreshCw className="size-4" />
                                                                </MessageAction>
                                                            )}
                                                        </MessageActions>
                                                    )}
                                                </div>
                                            </div>
                                        </Message>
                                    </div>
                                );
                            })}

                            {/* Streaming Loader with Shimmer */}
                            {isStreaming && (
                                <div className="flex items-start gap-4 animate-in fade-in duration-300">
                                    {/* Avatar matching assistant style */}
                                    <div className="size-10 rounded-xl flex items-center justify-center shrink-0 shadow-lg bg-gradient-to-br from-slate-700 to-slate-800 text-white border border-border/50">
                                        <Sparkles className="size-5" />
                                    </div>

                                    {/* Thinking bubble */}
                                    <div className="flex flex-col gap-2 min-w-0 max-w-[80%]">
                                        <div className="rounded-2xl px-5 py-4 shadow-lg bg-secondary/50 border border-border/50 rounded-tl-sm backdrop-blur-sm">
                                            <div className="flex items-center gap-3">
                                                <Loader size={16} className="text-primary" />
                                                <div className="flex flex-col gap-0.5">
                                                    <Shimmer className="text-sm font-medium">
                                                        Analyzing your question...
                                                    </Shimmer>
                                                    <span className="text-xs text-muted-foreground/70">Searching knowledge base</span>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </>
                    )}
                </ConversationContent>
                <ConversationScrollButton className="bg-background/90 backdrop-blur-sm border-border/50 shadow-lg hover:bg-secondary" />
            </Conversation>

            {/* Premium Prompt Input */}
            <PromptInput
                onSubmit={() => handleSubmit()}
                className="bg-gradient-to-b from-background/90 to-background/70 backdrop-blur-xl border border-border/50 rounded-2xl shadow-2xl shadow-black/20 p-3"
            >
                <PromptInputAttachments>
                    {(file) => (
                        <PromptInputAttachment
                            data={file}
                            className="bg-secondary/50 border border-border/50 rounded-xl"
                        />
                    )}
                </PromptInputAttachments>

                <PromptInputTextarea
                    placeholder="Ask me anything about freelancing..."
                    value={input}
                    onChange={(e) => setInput(e.currentTarget.value)}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            handleSubmit();
                        }
                    }}
                    className="min-h-[56px] bg-transparent border-none focus-visible:ring-0 resize-none px-4 py-4 text-base placeholder:text-muted-foreground/50"
                />

                <PromptInputFooter className="px-3 pb-2 justify-between">
                    <PromptInputTools className="gap-2">
                        <PromptInputActionMenu>
                            <PromptInputActionMenuTrigger className="rounded-xl hover:bg-secondary/80 transition-colors" />
                            <PromptInputActionMenuContent>
                                <PromptInputActionAddAttachments />
                            </PromptInputActionMenuContent>
                        </PromptInputActionMenu>
                        <div className="flex items-center gap-1.5 text-xs text-muted-foreground/70 px-3 py-1.5 rounded-full bg-secondary/30">
                            <span className="relative flex size-2">
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                                <span className="relative inline-flex rounded-full size-2 bg-emerald-500"></span>
                            </span>
                            Online
                        </div>
                    </PromptInputTools>

                    <button
                        type="submit"
                        onClick={handleSubmit}
                        disabled={!input.trim() || isStreaming}
                        className="bg-gradient-to-r from-indigo-500 to-purple-600 hover:from-indigo-600 hover:to-purple-700 text-white rounded-xl px-5 py-2.5 font-medium shadow-lg shadow-indigo-500/25 transition-all duration-300 hover:scale-105 hover:shadow-xl hover:shadow-indigo-500/30 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100 flex items-center gap-2"
                    >
                        {isStreaming ? (
                            <Loader size={16} className="text-white" />
                        ) : (
                            'Send'
                        )}
                    </button>
                </PromptInputFooter>
            </PromptInput>

            {/* Footer with Context Token Usage */}
            <div className="flex items-center justify-center gap-4 pb-2">
                <p className="text-xs text-muted-foreground/40">
                    Powered by AI • Knowledge from Workforce 3.0
                </p>
                {messages.length > 0 && (
                    <Context
                        usedTokens={totalInputTokens + totalOutputTokens}
                        maxTokens={128000}
                        usage={{
                            inputTokens: totalInputTokens,
                            outputTokens: totalOutputTokens,
                            totalTokens: totalInputTokens + totalOutputTokens,
                            inputTokenDetails: { noCacheTokens: undefined, cacheReadTokens: undefined, cacheWriteTokens: undefined },
                            outputTokenDetails: { textTokens: undefined, reasoningTokens: undefined },
                        }}
                    >
                        <ContextTrigger className="h-7 px-2 text-xs" />
                        <ContextContent align="center" side="top">
                            <ContextContentHeader />
                            <ContextContentBody>
                                <div className="space-y-1">
                                    <ContextInputUsage />
                                    <ContextOutputUsage />
                                </div>
                            </ContextContentBody>
                        </ContextContent>
                    </Context>
                )}
            </div>
        </div>
    );
}
