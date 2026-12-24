import { InjectionToken, inject } from '@angular/core';
import type { AssistantProvider } from './engine';
import { ServerAssistant } from './server-assistant';

/**
 * The engine behind MediAssist. Without the server it is the free, offline rule-based provider;
 * with the server (`?api=1`) the server's engine answers and the built-in one is the fallback and
 * the emergency safety net (see ServerAssistant). Another provider, e.g. an AI-backed one, can
 * replace this factory without any change to the chat UI: all follow the AssistantProvider contract.
 */
export const ASSISTANT_PROVIDER = new InjectionToken<AssistantProvider>('ASSISTANT_PROVIDER', {
  providedIn: 'root',
  factory: () => inject(ServerAssistant),
});
