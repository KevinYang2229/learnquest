import {z} from 'zod';
export const villageStop = z.enum(['gate','rabbit','squirrel','owl','bridge','ring','mill']);
export type VillageStop=z.infer<typeof villageStop>;
export interface VillageEvents {
 'village:visit':VillageStop;
 'village:ready':boolean;
 'village:depart':VillageStop|null;
 'village:arrive':VillageStop|null;
 'village:pause':boolean;
}
