import { InjectionToken } from '@angular/core';
import { type AssistantProvider, RuleBasedAssistant } from './engine';

/**
 * The engine behind MediAssist. Today it is the free, offline rule-based provider;
 * a server-side or AI-backed provider can replace this factory later without any
 * change to the chat UI, because both follow the AssistantProvider contract.
 */
export const ASSISTANT_PROVIDER = new InjectionToken<AssistantProvider>('ASSISTANT_PROVIDER', {
  providedIn: 'root',
  factory: () => new RuleBasedAssistant(),
});
