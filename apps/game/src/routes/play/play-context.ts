import { createContext, useContext } from 'react';
import { useOutletContext } from 'react-router';
import type { PlayApi } from '@/features/adventure/api/play-api';
import type { ChildSession } from '@/features/adventure/model/child-session';

export interface PlayContext {
  session: ChildSession;
  api: PlayApi;
  /** The child token was refused or ran out: leave child mode and go back to the parent entry. */
  expire: () => void;
}

export function usePlay(): PlayContext {
  return useOutletContext<PlayContext>();
}

/** Tests inject a fake API factory here; production builds one from the Edge API base URL. */
export const PlayApiFactoryContext = createContext<
  ((session: ChildSession) => PlayApi) | null | undefined
>(undefined);

export function usePlayApiFactory() {
  return useContext(PlayApiFactoryContext);
}
