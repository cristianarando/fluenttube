import {
  ApiErrorPayload,
  HealthResponse,
  IngestResponseDTO,
  JobDTO,
  PaginatedResponse,
  VideoDetailDTO,
  VideoProgressResponseDTO,
  VideoSummaryDTO,
} from './types';
const getApiBaseUrl = (): string => {
  if (import.meta.env.VITE_API_BASE_URL) {
    return import.meta.env.VITE_API_BASE_URL;
  }
  if (typeof window !== 'undefined' && window.location) {
    return `${window.location.protocol}//${window.location.hostname}:8000/api`;
  }
  return 'http://127.0.0.1:8000/api';
};

const API_BASE_URL = getApiBaseUrl();

export class ApiError extends Error {
  code: string;
  retryable: boolean;
  details: Record<string, unknown>;
  requestId: string;
  statusCode: number;

  constructor(
    statusCode: number,
    code: string,
    message: string,
    retryable: boolean = false,
    details: Record<string, unknown> = {},
    requestId: string = ''
  ) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.code = code;
    this.retryable = retryable;
    this.details = details;
    this.requestId = requestId;
  }
}

export async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const url = `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;

  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  if (!response.ok) {
    let errorPayload: ApiErrorPayload | null = null;
    try {
      errorPayload = (await response.json()) as ApiErrorPayload;
    } catch {
      // Non-JSON response
    }

    if (errorPayload && errorPayload.error) {
      const err = errorPayload.error;
      throw new ApiError(
        response.status,
        err.code,
        err.message,
        err.retryable,
        err.details,
        err.request_id
      );
    }

    throw new ApiError(
      response.status,
      'HTTP_ERROR',
      `Request failed with status ${response.status}`,
      false,
      {},
      ''
    );
  }

  return response.json() as Promise<T>;
}

// Retrying a selected File after a lost HTTP response reuses the same import.
const uploadIds = new WeakMap<File, string>();

export const apiClient = {
  uploadVideo: (file: File): Promise<IngestResponseDTO> => {
    const body = new FormData();
    const id = uploadIds.get(file) ?? crypto.randomUUID();
    uploadIds.set(file, id);
    body.append('client_request_id', id);
    body.append('video_file', file);
    return request<IngestResponseDTO>('/videos/upload', { method: 'POST', body });
  },
  downloadBackup: async (drafts:string|null, preferences:string|null) => {
    const response = await fetch(API_BASE_URL+'/backup', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({drafts,preferences})});
    if (!response.ok) {
      const failure = await response.json().catch(()=>null);
      throw new Error(failure?.error?.message || 'Could not create backup.');
    }
    return response.blob();
  },
  getStorage: (): Promise<import('./types').StorageSummaryDTO> =>
    request<import('./types').StorageSummaryDTO>('/storage'),
  optimizeStorage: (
    options: import('./types').StorageOptimizeRequestDTO = {}
  ): Promise<import('./types').StorageOptimizeResponseDTO> =>
    request<import('./types').StorageOptimizeResponseDTO>('/storage/optimize', {
      method: 'POST',
      body: JSON.stringify(options),
    }),
  getThumbnailUrl: (id: number) => API_BASE_URL + '/videos/' + id + '/thumbnail',
  getMistakes: (id: number) => request<{segment_ids: number[]}>('/videos/' + id + '/mistakes'),
  getReviews: () => request<import('./types').ReviewQueueDTO>('/reviews'),
  getNotebook: () => request<import('./types').NotebookDTO>('/reviews/notebook'),
  getMatches: (id: string) => request<import('./types').ReviewContextDTO[]>('/reviews/cards/' + encodeURIComponent(id) + '/matches'),
  pairExpression: (id: string, context_segment_id: number) => request<{ok: true}>('/reviews/cards/' + encodeURIComponent(id) + '/pair', {
    method: 'POST', body: JSON.stringify({context_segment_id}),
  }),
  updateExample: (id: string, example: string) => request<{ok: true}>('/reviews/cards/' + encodeURIComponent(id), {
    method: 'PATCH', body: JSON.stringify({example}),
  }),
  deleteExpression: (id: string) => request<{ok: true}>('/reviews/cards/' + encodeURIComponent(id), {method: 'DELETE'}),
  changeReview: (action: 'resolve' | 'postpone', {segment_id, attempt_id, revision_id}: import('./types').ReviewVersion) =>
    request<{ok: true}>('/reviews/' + action, {
      method: 'POST', body: JSON.stringify({segment_id, attempt_id, revision_id}),
    }),
  savePhrase: (segment_id: number, phrase?: string) => request<{ok: true}>('/reviews/save', {
    method: 'POST', body: JSON.stringify({segment_id, phrase}),
  }),
  dismissMistake: (attempt_id: number) => request<{ok: true}>('/reviews/dismiss', {
    method: 'POST', body: JSON.stringify({attempt_id}),
  }),
  pairContext: (segment_id: number, context_segment_id: number) => request<{ok: true}>('/reviews/pair', {
    method: 'POST', body: JSON.stringify({segment_id, context_segment_id}),
  }),
  correctTranscript: (id: number, previous_text: string, text: string) => request<VideoDetailDTO>('/segments/' + id + '/transcript', {
    method: 'PATCH', body: JSON.stringify({previous_text, text}),
  }),
  discardImport: (id: string) => request<{discarded: boolean}>('/jobs/' + id, {method: 'DELETE'}),
  getVideoMediaUrl: (videoId: number): string => `${API_BASE_URL}/videos/${videoId}/media?playback=2`,
  getReferenceAudioUrl: (segmentId: number): string => `${API_BASE_URL}/segments/${segmentId}/reference-audio`,
  getHealth: (): Promise<HealthResponse> => request<HealthResponse>('/health'),
  getJob: (jobId: string): Promise<JobDTO> => request<JobDTO>(`/jobs/${jobId}`),
  resumeLocalJob: (jobId: string): Promise<JobDTO> => request<JobDTO>(`/jobs/${jobId}/resume`, { method: 'POST' }),
  getLocalImports: (): Promise<JobDTO[]> => request<JobDTO[]>('/jobs/recoverable/local'),
  getVideos: (limit: number = 50, offset: number = 0): Promise<PaginatedResponse<VideoSummaryDTO>> =>
    request<PaginatedResponse<VideoSummaryDTO>>(`/videos?limit=${limit}&offset=${offset}`),
  deleteVideo: (id: number): Promise<{ deleted: boolean; video_id: number; segment_ids: number[] }> =>
    request<{ deleted: boolean; video_id: number; segment_ids: number[] }>(`/videos/${id}`, { method: 'DELETE' }),
  getVideo: (id: number): Promise<VideoDetailDTO> => request<VideoDetailDTO>(`/videos/${id}`),
  updateVideoProgress: (id: number, lastSegmentId: number): Promise<VideoProgressResponseDTO> =>
    request<VideoProgressResponseDTO>(`/videos/${id}/progress`, {
      method: 'PATCH',
      body: JSON.stringify({ last_segment_id: lastSegmentId }),
    }),
  createSession: (segmentId: number, data?: { client_request_id?: string; resume?: boolean }): Promise<import('./types').SessionResponseDTO> =>
    request<import('./types').SessionResponseDTO>(`/segments/${segmentId}/sessions`, {
      method: 'POST',
      body: JSON.stringify(data || {}),
    }),
  getSession: (sessionId: string): Promise<import('./types').SessionResponseDTO> =>
    request<import('./types').SessionResponseDTO>(`/sessions/${sessionId}`),
  getHint: (sessionId: string, displayTokenIndex: number, letterCount = 1): Promise<import('./types').HintResponseDTO> =>
    request<import('./types').HintResponseDTO>(`/sessions/${sessionId}/hint`, {
      method: 'POST',
      body: JSON.stringify({ display_token_index: displayTokenIndex, letter_count: letterCount }),
    }),
  revealAnswer: (sessionId: string): Promise<import('./types').RevealResponseDTO> =>
    request<import('./types').RevealResponseDTO>(`/sessions/${sessionId}/reveal`, {
      method: 'POST',
    }),
  checkDictation: (sessionId: string, data: import('./types').CheckRequestDTO): Promise<import('./types').DictationResultDTO> =>
    request<import('./types').DictationResultDTO>(`/sessions/${sessionId}/check`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  evaluateShadowing: (
    segmentId: number,
    audioBlob: Blob,
    clientRequestId?: string,
    evaluationVersion: '1' | '2' = '1'
  ): Promise<import('./types').ShadowingEvaluateResponseDTO> => {
    const formData = new FormData();
    const type = audioBlob.type || '';
    const extension = type.includes('ogg')
      ? 'ogg'
      : type.includes('mp4')
      ? 'mp4'
      : type.includes('wav')
      ? 'wav'
      : 'webm';
    formData.append('audio_file', audioBlob, `shadowing_capture.${extension}`);
    formData.append('segment_id', segmentId.toString());
    formData.append('evaluation_version', evaluationVersion);
    formData.append(
      'client_request_id',
      clientRequestId || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `req_${Date.now()}`)
    );

    return request<import('./types').ShadowingEvaluateResponseDTO>('/shadowing/evaluate', {
      method: 'POST',
      body: formData,
    });
  },
  getShadowingAttempts: (
    segmentId: number,
    limit: number = 20,
    offset: number = 0
  ): Promise<PaginatedResponse<import('./types').ShadowingAttemptDTO>> =>
    request<PaginatedResponse<import('./types').ShadowingAttemptDTO>>(
      `/segments/${segmentId}/shadowing-attempts?limit=${limit}&offset=${offset}`
    ),
  explainSegment: (
    segmentId: number,
    language: string = 'en'
  ): Promise<import('./types').TutorExplanationDTO> =>
    request<import('./types').TutorExplanationDTO>('/tutor/explain', {
      method: 'POST',
      body: JSON.stringify({ segment_id: segmentId, language }),
    }),
  explainVocabulary: (
    req: import('./types').VocabularyExplainRequestDTO
  ): Promise<import('./types').VocabularyExplainResponseDTO> =>
    request<import('./types').VocabularyExplainResponseDTO>('/vocabulary/explain', {
      method: 'POST',
      body: JSON.stringify(req),
    }),
  getSentenceIpa: (segmentId: number): Promise<import('./types').SentenceIpaDTO> =>
    request<import('./types').SentenceIpaDTO>(`/british/sentence/${segmentId}`),
  getDictionaryEntry: (word: string): Promise<import('./types').DictionaryEntryDTO> =>
    request<import('./types').DictionaryEntryDTO>(`/british/dictionary?word=${encodeURIComponent(word)}`),
  getBritishAudioUrl: (text: string): string =>
    `${API_BASE_URL}/british/audio?text=${encodeURIComponent(text)}`,
};



export const phoneticsAudioUrl = (path: string) => API_BASE_URL + "/phonetics" + path;
