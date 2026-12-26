export type SpeechState = 'unloaded' | 'loading' | 'ready' | 'unavailable';
export type JobKind = 'local_ingest' | 'shadowing';
export type JobStatus = 'queued' | 'running' | 'succeeded' | 'failed';

export interface SpeechHealthDTO {
  state: SpeechState;
  device: string | null;
  model: string | null;
  compute_type: string | null;
  gpu_name: string | null;
  free_vram_mb: number | null;
  last_error: string | null;
}

export interface TutorHealthDTO {
  state?: string;
  enabled: boolean;
  provider: string | null;
}

export interface HealthResponse {
  local_only?: boolean;
  status: string;
  database: string;
  ffmpeg_available: boolean;
  speech: SpeechHealthDTO;
  tutor: TutorHealthDTO;
}

export interface ApiErrorDetail {
  code: string;
  message: string;
  retryable: boolean;
  details: Record<string, unknown>;
  request_id: string;
}

export interface ApiErrorPayload {
  error: ApiErrorDetail;
}

export interface SegmentDTO {
  id: number;
  video_id: number;
  position: number;
  start_seconds: number;
  end_seconds: number;
  text: string;
  timing_quality: string;
  completed: boolean;
  revealed: boolean;
  shadowing_unlocked: boolean;
  best_word_match_score?: number | null;
  best_overall_score?: number | null;
}

export interface VideoSummaryDTO {
  resume_position?: number | null;
  has_thumbnail?: boolean;
  id: number;
  source_key: string;
  source_type?: 'local' | 'unavailable';
  title: string;
  channel?: string | null;
  duration_seconds: number;
  transcription_source: string;
  segment_count: number;
  completed_count: number;
  last_segment_id?: number | null;
  created_at: string;
}

export interface VideoDetailDTO extends VideoSummaryDTO {
  segments: SegmentDTO[];
}

export interface JobErrorDTO {
  code: string;
  message: string;
  retryable?: boolean;
  details?: Record<string, unknown>;
}

export interface JobDTO {
  title?: string | null;
  id: string;
  kind: JobKind;
  status: JobStatus;
  stage?: string | null;
  progress?: number | null;
  result?: Record<string, unknown> | null;
  error?: JobErrorDTO | null;
  created_at: string;
  started_at?: string | null;
  finished_at?: string | null;
}

export interface IngestResponseDTO {
  job_id?: string | null;
  video_id?: number | null;
  status: string;
  cached: boolean;
}

export interface VideoProgressUpdateDTO {
  last_segment_id: number;
}

export interface VideoProgressResponseDTO {
  last_segment_id: number;
  last_opened_at: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
}

export interface SessionCreateDTO {
  client_request_id?: string;
}

export interface SessionResponseDTO {
  previous_reference_text?: string | null;
  id: string;
  segment_id: number;
  hinted_display_indices: number[];
  hinted_prefixes?: Record<number, string>;
  answer_revealed: boolean;
  last_input: string;
  last_result?: Record<string, unknown> | null;
  created_at: string;
}

export interface HintRequestDTO {
  letter_count?: number;
  display_token_index: number;
}

export interface HintResponseDTO {
  hint_prefix?: string;
  display_token_index: number;
  hint_letter: string;
  hinted_display_indices: number[];
}

export interface RevealResponseDTO {
  text: string;
  shadowing_unlocked: boolean;
  completed: boolean;
}

export interface CheckRequestDTO {
  input_text: string;
  client_request_id?: string;
  review_segment_id?: number;
}

export interface ReviewContextDTO {
  segment_id: number;
  video_id: number;
  position: number;
  title: string;
  available: boolean;
}

export interface ReviewItemDTO extends ReviewContextDTO {
  card_id?: string | null;
  phrase: string;
  revision_id: number;
  error_type: string;
  assisted: boolean;
  attempt_id: number | null;
  due_at: string;
  due: boolean;
  transfer: ReviewContextDTO | null;
}

export interface ReviewQueueDTO {
  items: ReviewItemDTO[];
  stats: Record<'assisted' | 'repeated' | 'first_unseen', { attempts: number; correct: number }>;
}

export interface ReviewVersion {
  segment_id: number;
  revision_id: number;
  attempt_id: number | null;
}

export interface MistakeDTO extends ReviewVersion {
  attempt_id: number;
  video_id: number;
  title: string;
  position: number;
  sentence: string;
  answer: string;
  operation: 'omission' | 'insertion' | 'substitution';
  word: string;
}

export interface ExpressionDTO {
  id: string;
  segment_id: number;
  title: string;
  position: number;
  sentence: string;
  phrase: string;
  example: string;
}

export interface NotebookDTO {
  mistakes: MistakeDTO[];
  cards: ExpressionDTO[];
}

export interface AlignmentOpDTO {
  op: 'match' | 'substitution' | 'insertion' | 'omission';
  target_index?: number | null;
  input_index?: number | null;
  target?: string | null;
  input?: string | null;
}

export interface DictationResultDTO {
  attempt_id: number;
  is_exact: boolean;
  score: number;
  distance: number;
  completed: boolean;
  shadowing_unlocked: boolean;
  assisted: boolean;
  alignment: AlignmentOpDTO[];
  rules_version: string;
}

export interface ShadowingEvaluateResponseDTO {
  job_id: string;
  status: string;
}

export type DisplayTokenStatus = 'matched' | 'uncertain' | 'substituted' | 'omitted';

export interface ShadowingDisplayTokenAssessment {
  display_index: number;
  text: string;
  status: DisplayTokenStatus;
  asr_confidence: number | null;
  canonical_tokens: string[];
}

export interface ShadowingInsertion {
  text: string;
  asr_confidence: number | null;
}

export interface ShadowingResultDTO {
  evaluation_version?: string;
  prosody?: ProsodyResult | null;

  attempt_id?: number;
  job_id?: string;
  segment_id: number;
  status: 'scored' | 'unscorable';
  recognized_text: string;
  word_match_score?: number | null;
  timing_similarity_score?: number | null;
  overall_score?: number | null;
  spoken_duration?: number | null;
  reference_duration?: number | null;
  timing_basis?: string | null;
  alignment: ShadowingDisplayTokenAssessment[];
  insertions?: ShadowingInsertion[];
  warning_codes: string[];
  scoring_version?: string;
  model_name?: string;
  device?: string;
  inference_time_ms?: number;
}

export interface ShadowingAttemptDTO extends ShadowingResultDTO {
  id: number;
  job_id: string;
  reference_text?: string;
  current_transcript?: boolean;
  created_at: string;
}

export type TutorKeyVocabularyType = 'phrasal_verb' | 'idiom' | 'slang' | 'grammar' | 'word';

export interface TutorKeyVocabularyItem {
  example: string;
  term: string;
  type: TutorKeyVocabularyType;
  explanation: string;
}

export interface TutorConnectedSpeechItem {
  fragment: string;
  tip: string;
}

export interface TutorExampleItem {
  sentence: string;
  explanation: string;
}

export interface TutorExplanationDTO {
  spanish_translation: string;
  segment_id: number;
  language: string;
  contextual_meaning: string;
  key_vocabulary: TutorKeyVocabularyItem[];
  connected_speech: TutorConnectedSpeechItem[];
  example: TutorExampleItem;
  cached: boolean;
  provider: string;
  model: string;
}

export interface TutorExplainRequestDTO {
  segment_id: number;
  language?: string;
}

export interface DictionaryEntryDTO {
  senses?: { part_of_speech: string; meaning: string; examples: string[]; lemma: string }[];
  definition_source?: string | null;
  word: string;
  phonetic_uk: string | null;
  ipa_options?: string[];
  ipa_quality?: string;
  ipa_source?: string | null;
  ipa_version?: string | null;
  ipa_notes?: string[];
  part_of_speech: string | null;
  definition_en: string | null;
  definition_es: string | null;
  example_en: string | null;
  audio_url: string;
  cached: boolean;
}

export interface VocabularyExampleItem {
  en: string;
  translation: string;
}

export interface VocabularyExplainRequestDTO {
  segment_id: number;
  term: string;
  selection_start?: number | null;
  selection_end?: number | null;
  explanation_language?: string;
}

export interface VocabularyExplainResponseDTO {
  term: string;
  lemma?: string | null;
  part_of_speech?: string | null;
  meaning_en: string;
  translation: string;
  contextual_meaning: string;
  usage_notes: string[];
  examples: VocabularyExampleItem[];
  collocations: string[];
  other_senses: string[];
  warnings: string[];
  cached: boolean;
  provider: string;
  model: string;
}


export interface AcousticFeatures {
  energy_rms?: number[];
  activity_window?: {start_seconds:number; end_seconds:number} | null;
  clipped_ratio?: number;
  rms_dbfs?: number;
  status: string;
  duration_seconds: number;
  voiced_ratio: number;
  pitch_times_seconds: number[];
  pitch_semitones: (number | null)[];
  pitch_range_semitones: number | null;
  pauses: { start_seconds: number; end_seconds: number }[];
  warning_codes: string[];
}

export interface ProsodyResult {
  status: string;
  normalization_method?: string;
  reference?: AcousticFeatures;
  recording?: AcousticFeatures;
  warning_codes: string[];
}

export interface SentenceIpaDTO {
  segment_id: number;
  words: { text: string; readings: string[] }[];
}

export interface CachedModelDTO {
  name: string;
  bytes: number;
  active: boolean;
}

export interface StorageSummaryDTO {
  videos_bytes: number;
  video_count: number;
  playback_copies_bytes: number;
  playback_copy_count: number;
  temp_files_bytes: number;
  temp_file_count: number;
  orphan_media_bytes: number;
  orphan_media_count: number;
  tts_cache_bytes: number;
  tts_cache_count: number;
  database_bytes: number;
  db_backups_bytes: number;
  db_backups_count: number;
  models_bytes: number;
  cached_models: CachedModelDTO[];
  total_bytes: number;
  reclaimable_bytes: number;
}

export interface StorageOptimizeRequestDTO {
  compact_playback_copies?: boolean;
  clean_temp_files?: boolean;
  clean_orphan_media?: boolean;
  clean_db_backups?: boolean;
  clean_tts_cache?: boolean;
  vacuum_database?: boolean;
  backfill_thumbnails?: boolean;
}

export interface StorageOptimizeResponseDTO {
  skipped_playback_copies: number;
  skip_reasons: string[];
  bytes_freed: number;
  compacted_videos: number;
  removed_temp_files: number;
  removed_orphan_files: number;
  removed_db_backups: number;
  removed_tts_files: number;
  generated_thumbnails: number;
  summary: StorageSummaryDTO;
}
