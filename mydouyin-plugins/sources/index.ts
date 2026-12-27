import type { VideoSourceRule } from "./types";
import { rouvRule } from "./rouv";
import { fiftyOneRules } from "./51blk";

export const SOURCE_RULES: VideoSourceRule[] = [rouvRule, ...fiftyOneRules];
