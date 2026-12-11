export type Status = 'LOW' | 'REVIEW' | 'REFER' | 'RE-RECORD';

/** What the ML model must return for one recording. */
export interface ModelOutput {
  windowProbs: number[];   // AD-pattern score (0..1) for each clean 4 s window
  totalWindows: number;    // windows before rejection
  repairedChannels: string[];
  // filled by the model service; absent in demo results and older cases
  model?: string;
  bandsByChannel?: Record<string, Record<string, number>>;
  thetaAlpha?: number; spectralEntropy?: number;
  drivers?: { feature: string; channel: string; effect: number; z: number }[];
  rules?: { conditions: { feature: string; channel: string; level: 'low' | 'medium' | 'high' }[]; firing: number; score: number }[];
  features: { name: string; channels: string[]; direction: 'higher' | 'lower' }[];
}

export interface AlertResult { channel: 'email' | 'gchat' | 'whatsapp' | 'telegram'; state: 'sent' | 'dry-run' | 'failed'; detail?: string }

export interface Ack { at: string; by?: string }

export interface Case extends ModelOutput {
  id: string; caseId: string; fileName: string; fileHash?: string; createdAt: string; demo: boolean;
  acknowledgedAt?: string; acknowledgedBy?: string;
  status: Status; score: number; agreement: number; alerts: AlertResult[];
}
