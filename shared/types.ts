import type { FightSettings } from './fight.ts';
export type Lang = 'cs' | 'en';
/** A text that exists in every supported language. */
export type L = Record<Lang, string>;
export type Difficulty = 'easy' | 'medium' | 'hard';
/** matching / ordering are reserved: the database accepts them, the first release does not play them. */
export type QuestionType = 'choice' | 'truefalse' | 'number';
export type ModeId = 'sums' | 'fight' | 'homiquiz' | 'starforge' | 'dino' | 'cyber' | 'treasure' | 'wild';
/** mission: Among Sums and Homi Fight run on their own engines, with their own state sent many times a second. */
export type Phase = 'lobby' | 'tutorial' | 'countdown' | 'question' | 'reveal' | 'mission' | 'results';

export interface Avatar {
  char: string; color: number; hair: string; hat: string; glasses: string; outfit: string; item: string; scene: string;
  ride: string; pet: string; trail: string;
}

export interface QuestionData {
  /** choice */ options?: L[]; correct?: number;
  /** truefalse */ truth?: boolean;
  /** number */ answer?: number;
}
export interface Question {
  id: number; quizId: number; position: number; type: QuestionType; text: L; data: QuestionData;
  explanation: L; difficulty: Difficulty; grade: number; topicId: number; timeLimit: number;
}
export interface Topic { id: number; subjectId: number; grade: number; name: L; sort: number; quizCount?: number }
/** Endless practice: one topic, problems generated fresh for every game. */
export interface PracticeTopic { id: string; grade: number; name: L; desc: L; parts: { id: number; name: L }[] }
export type PracticeDifficulty = Difficulty | 'rising';
export interface Subject { id: number; slug: string; name: L }
export interface Quiz {
  id: number; subjectId: number; topicId: number; grade: number; title: L; description: L; difficulty: Difficulty | 'mixed';
  published: boolean; featured: boolean; questionCount: number; estMinutes: number;
}

export interface RoomSettings {
  rounds: number; shuffle: boolean; speedBonus: boolean; timeFactor: number;
  autoAdvance: boolean; chat: boolean; lateJoin: boolean; locked: boolean;
  /** every mode can be played alone or in two teams */
  teams: boolean;
  /** Among Sums only */
  sums?: SumsSettings;
  /** Homi Fight only */
  fight?: FightSettings;
}
export interface SumsSettings { minutes: number; physicists: number; tasks: number; killCooldown: number; meetingSeconds: number; confirmEjects: boolean; ship: 'auto' | 'small' | 'medium' | 'large' }

export type Answer = number | boolean;

export interface GameEvent { id: number; key: string; params: Record<string, string | number> }


export interface PublicPlayer {
  id: string; nick: string; avatar: Avatar; team: 0 | 1 | null; connected: boolean; score: number; rank: number;
  ready: boolean; answered: boolean;
  /** places gained (+) or lost (−) with the last question */
  moved: number;
}
export interface HostPlayer extends PublicPlayer {
  correct: number; wrong: number; accuracy: number | null; flags: Flag[];
}
export interface Flag { key: 'fast' | 'duplicate' | 'reconnect' | 'spam'; count: number }

export interface PublicQuestion {
  type: QuestionType; text: L; options?: L[]; difficulty: Difficulty; special: boolean;
}
export interface Reveal {
  correct: Answer; explanation: L; right: number; wrong: number; none: number; distribution: number[];
}
export interface TeamView { score: number; avgAccuracy: number | null; size: number; data: any }

export interface Snapshot {
  pin: string; phase: Phase; paused: boolean; hostAway: boolean; remainingMs: number | null; durationMs: number | null;
  round: number; rounds: number; mode: ModeId; quiz: { title: L; grade: number; difficulty?: PracticeDifficulty }; settings: RoomSettings;
  playerCount: number; players: PublicPlayer[]; question: PublicQuestion | null; reveal: Reveal | null;
  answeredCount: number; teams: TeamView[] | null; events: GameEvent[];
}
export interface PlayerSnapshot extends Snapshot {
  me: {
    id: string; nick: string; avatar: Avatar; team: 0 | 1 | null; score: number; rank: number; ready: boolean;
    correct: number; wrong: number; streak: number; moved: number;
    answer: Answer | null; answered: boolean;
    /** gain is in the unit of the mode: points, distance, eggs, coins, island value, paws */
    last: { correct: boolean; answered: boolean; gain: number } | null;
    /** what the mode shows on this phone */
    data: any;
    outcome: GameEvent | null;
  };
}
export interface HostSnapshot extends Snapshot {
  players: HostPlayer[];
  analytics: {
    correct: number; wrong: number; accuracy: number | null;
    byDifficulty: Record<Difficulty, { correct: number; wrong: number }>;
    questions: { round: number; text: L; difficulty: Difficulty; right: number; wrong: number; none: number }[];
  };
  /** what the mode draws on the big screen */
  board: any;
  chatLog: ChatMessage[];
}
export interface ChatMessage { id: number; playerId: string; nick: string; msg: number }
export type Ack<T = {}> = ({ ok: true } & T) | { ok: false; error: string };
