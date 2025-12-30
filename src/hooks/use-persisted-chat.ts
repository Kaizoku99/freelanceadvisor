'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { useQuery, useMutation } from 'convex/react';
import { api } from '../../convex/_generated/api';
import { Id } from '../../convex/_generated/dataModel';

// Types matching Convex schema
export interface PersistedMessage {
    _id: Id<"messages">;
    chatId: Id<"chats">;
    role: 'user' | 'assistant' | 'system';
    content: string;
    createdAt: number;
    metadata?: {
        citations?: { title: string; url: string }[];
        model?: string;
        toolCalls?: { name: string; args: unknown; result?: unknown }[];
    };
}

export interface PersistedChat {
    _id: Id<"chats">;
    title?: string;
    createdAt: number;
    updatedAt: number;
}

export interface UsePersistedChatOptions {
    chatId?: Id<"chats"> | null;
    onChatCreated?: (chatId: Id<"chats">) => void;
}

export function usePersistedChat(options: UsePersistedChatOptions = {}) {
    const { chatId: externalChatId, onChatCreated } = options;
    const [isInitialized, setIsInitialized] = useState(false);

    // Track the actual current chat ID - use external if provided, otherwise internal
    const [internalChatId, setInternalChatId] = useState<Id<"chats"> | null>(null);
    const currentChatId = externalChatId ?? internalChatId;

    // Ref to prevent race conditions during chat creation
    const isCreatingChatRef = useRef(false);
    const pendingChatIdRef = useRef<Id<"chats"> | null>(null);

    // Convex queries
    const chats = useQuery(api.memory.listChats, { limit: 50 });
    const messages = useQuery(
        api.memory.getMessages,
        currentChatId ? { chatId: currentChatId } : 'skip'
    );

    // Convex mutations
    const createChatMutation = useMutation(api.memory.createChat);
    const addMessageMutation = useMutation(api.memory.addMessage);
    const updateChatTitleMutation = useMutation(api.memory.updateChatTitle);
    const deleteChatMutation = useMutation(api.memory.deleteChat);

    // Create a new chat and return its ID
    const createChat = useCallback(async (title?: string): Promise<Id<"chats">> => {
        const chatId = await createChatMutation({ title });
        setInternalChatId(chatId);
        pendingChatIdRef.current = chatId;
        onChatCreated?.(chatId);
        return chatId;
    }, [createChatMutation, onChatCreated]);

    // Ensure we have a chat (create one if needed) - returns the chat ID
    const ensureChat = useCallback(async (): Promise<Id<"chats">> => {
        // If we already have a chat ID, use it
        if (currentChatId) return currentChatId;

        // If we have a pending chat ID from recent creation, use it
        if (pendingChatIdRef.current) return pendingChatIdRef.current;

        // Prevent concurrent chat creation
        if (isCreatingChatRef.current) {
            // Wait for the pending creation to complete
            await new Promise(resolve => setTimeout(resolve, 200));
            if (pendingChatIdRef.current) return pendingChatIdRef.current;
            if (currentChatId) return currentChatId;
        }

        // Create a new chat
        isCreatingChatRef.current = true;
        try {
            const newChatId = await createChat();
            return newChatId;
        } finally {
            isCreatingChatRef.current = false;
        }
    }, [currentChatId, createChat]);

    // Add a message to the current chat - returns the chat ID used
    const addMessage = useCallback(async (
        role: 'user' | 'assistant' | 'system',
        content: string,
        metadata?: PersistedMessage['metadata']
    ): Promise<{ messageId: Id<"messages">; chatId: Id<"chats"> }> => {
        const chatId = await ensureChat();
        const messageId = await addMessageMutation({
            chatId,
            role,
            content,
            metadata,
        });
        return { messageId, chatId };
    }, [ensureChat, addMessageMutation]);

    // Switch to a different chat
    const switchChat = useCallback((chatId: Id<"chats"> | null) => {
        setInternalChatId(chatId);
        pendingChatIdRef.current = null;
        isCreatingChatRef.current = false;
    }, []);

    // Start a new chat (reset state)
    const newChat = useCallback(() => {
        setInternalChatId(null);
        pendingChatIdRef.current = null;
        isCreatingChatRef.current = false;
    }, []);

    // Update chat title
    const updateTitle = useCallback(async (chatId: Id<"chats">, title: string) => {
        await updateChatTitleMutation({ chatId, title });
    }, [updateChatTitleMutation]);

    // Auto-generate title from first user message
    const autoGenerateTitle = useCallback(async (chatId: Id<"chats">, firstMessage: string) => {
        // Truncate to first 50 chars
        const title = firstMessage.length > 50
            ? firstMessage.slice(0, 47) + '...'
            : firstMessage;
        await updateChatTitleMutation({ chatId, title });
    }, [updateChatTitleMutation]);

    // Delete a chat
    const deleteChat = useCallback(async (chatIdToDelete: Id<"chats">) => {
        await deleteChatMutation({ chatId: chatIdToDelete });
        if (chatIdToDelete === currentChatId) {
            setInternalChatId(null);
            pendingChatIdRef.current = null;
        }
    }, [currentChatId, deleteChatMutation]);

    // Sync internal state when external chatId changes
    useEffect(() => {
        if (externalChatId !== undefined) {
            pendingChatIdRef.current = null;
            isCreatingChatRef.current = false;
        }
    }, [externalChatId]);

    // Mark as initialized once data is loaded
    useEffect(() => {
        if (chats !== undefined) {
            setIsInitialized(true);
        }
    }, [chats]);

    return {
        // Current state
        currentChatId,
        isInitialized,

        // Data
        chats: chats ?? [],
        messages: messages ?? [],

        // Actions
        createChat,
        addMessage,
        switchChat,
        newChat,
        updateTitle,
        autoGenerateTitle,
        deleteChat,
        ensureChat,
    };
}
