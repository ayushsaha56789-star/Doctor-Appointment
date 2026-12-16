import { Injector } from '@angular/core';
import { AssistantState } from '@features/ai-assistant/assistant-state';
import { TourService } from '../onboarding';

/** "Take the tour again" from the help center: restarts the guided tour from step one. */
export function restartTour(injector: Injector): void {
  injector.get(TourService).start();
}

/** Opens the MediAssist chat. AssistantState is tiny and always loaded; the chat code loads on first open. */
export function openAssistant(injector: Injector): void {
  injector.get(AssistantState).open();
}
