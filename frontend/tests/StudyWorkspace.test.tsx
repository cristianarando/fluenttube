import { useReading, defaults } from '../src/stores/useReading';
import { screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderWithQueryClient } from './testUtils';
import { SegmentList } from '../src/components/SegmentList';
import { StudyPage } from '../src/pages/StudyPage';
import { apiClient } from '../src/api/client';
import { useStudyStore } from '../src/stores/useStudyStore';
import { VideoDetailDTO, SegmentDTO } from '../src/api/types';

describe('SegmentList Component', () => {
  const sampleSegments: SegmentDTO[] = [
    {
      id: 88,
      video_id: 10,
      position: 0,
      start_seconds: 0.0,
      end_seconds: 3.5,
      text: 'Secret sentence one.',
      timing_quality: 'good',
      completed: false,
      revealed: false,
      shadowing_unlocked: false,
    },
    {
      id: 92,
      video_id: 10,
      position: 1,
      start_seconds: 3.5,
      end_seconds: 6.2,
      text: 'Revealed sentence two.',
      timing_quality: 'good',
      completed: false,
      revealed: true,
      shadowing_unlocked: false,
    },
    {
      id: 105,
      video_id: 10,
      position: 2,
      start_seconds: 6.2,
      end_seconds: 9.0,
      text: 'Completed sentence three.',
      timing_quality: 'good',
      completed: true,
      revealed: false,
      shadowing_unlocked: true,
    },
  ];

  it('renders independent position numbers (#1, #2, #3) regardless of database IDs', () => {
    const handleSelect = vi.fn();
    renderWithQueryClient(
      <SegmentList
        segments={sampleSegments}
        activeSegmentId={88}
        onSelectSegment={handleSelect}
      />
    );

    expect(screen.getByText('#1')).toBeInTheDocument();
    expect(screen.getByText('#2')).toBeInTheDocument();
    expect(screen.getByText('#3')).toBeInTheDocument();

    // Verify DB IDs are NOT used as the segment numbering text
    expect(screen.queryByText('#88')).not.toBeInTheDocument();
    expect(screen.queryByText('#92')).not.toBeInTheDocument();
    expect(screen.queryByText('#105')).not.toBeInTheDocument();
  });

  it('conceals answer text for incomplete and unrevealed sentences', () => {
    const handleSelect = vi.fn();
    renderWithQueryClient(
      <SegmentList
        segments={sampleSegments}
        activeSegmentId={88}
        onSelectSegment={handleSelect}
      />
    );

    // Segment 88 is incomplete and unrevealed: text MUST NOT be visible
    expect(screen.queryByText('Secret sentence one.')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Sentence hidden until completed')).toBeInTheDocument();

    // Segment 92 is revealed: text MUST be visible
    expect(screen.getByText('Revealed sentence two.')).toBeInTheDocument();

    // Segment 105 is completed: text MUST be visible
    expect(screen.getByText('Completed sentence three.')).toBeInTheDocument();
  });

  it('triggers onSelectSegment with database ID when segment is clicked', () => {
    const handleSelect = vi.fn();
    renderWithQueryClient(
      <SegmentList
        segments={sampleSegments}
        activeSegmentId={88}
        onSelectSegment={handleSelect}
      />
    );

    const segmentTwoBtn = screen.getByRole('button', { name: /Sentence 2/i });
    fireEvent.click(segmentTwoBtn);

    expect(handleSelect).toHaveBeenCalledWith(92);
  });

  it('offers one tab stop and keyboard navigation across 500 sentences without moving the selection', () => {
    const segments = Array.from({length: 500}, (_, position) => ({
      ...sampleSegments[0], id: position + 1000, position,
    }));
    const select = vi.fn();
    const {rerender} = renderWithQueryClient(
      <SegmentList segments={segments} activeSegmentId={1001} onSelectSegment={select}/>
    );
    const list = screen.getByRole('list', {name: 'Sentence segment list'});
    const rows = list.querySelectorAll('button');
    expect(rows).toHaveLength(500);
    expect(list.querySelectorAll('[tabindex="0"]')).toHaveLength(1);
    expect(rows[1]).toHaveAttribute('tabindex', '0');
    rows[1].focus();
    fireEvent.keyDown(rows[1], {key: 'End'});
    expect(rows[499]).toHaveFocus();
    fireEvent.keyDown(rows[499], {key: 'ArrowUp'});
    expect(rows[498]).toHaveFocus();
    fireEvent.keyDown(rows[498], {key: 'Home'});
    expect(rows[0]).toHaveFocus();
    fireEvent.keyDown(rows[0], {key: 'ArrowDown', altKey: true});
    expect(rows[0]).toHaveFocus();
    expect(select).not.toHaveBeenCalled();
    fireEvent.click(rows[0]);
    expect(select).toHaveBeenCalledWith(1000);
    rerender(<SegmentList segments={segments} activeSegmentId={1000} onSelectSegment={select}/>);
    expect(rows[0]).toHaveAttribute('tabindex', '0');
    expect(rows[1]).toHaveAttribute('tabindex', '-1');
  });
});

describe('StudyPage Workspace Integration', () => {
  const mockSegments: SegmentDTO[] = [
    {
      id: 501,
      video_id: 5,
      position: 0,
      start_seconds: 0.0,
      end_seconds: 4.0,
      text: 'First practice sentence.',
      timing_quality: 'good',
      completed: true,
      revealed: false,
      shadowing_unlocked: true,
    },
    {
      id: 502,
      video_id: 5,
      position: 1,
      start_seconds: 4.0,
      end_seconds: 8.5,
      text: 'Second practice sentence.',
      timing_quality: 'good',
      completed: false,
      revealed: false,
      shadowing_unlocked: false,
    },
  ];

  const mockVideoDetail: VideoDetailDTO = {
    id: 5,
    source_key: 'jNQXAC9IVRw',
    title: 'Me at the zoo - Practice Audio Clip',
    channel: 'jawed',
    duration_seconds: 19.0,
    transcription_source: 'captions_manual',
    segment_count: 2,
    completed_count: 1,
    last_segment_id: 502,
    created_at: new Date().toISOString(),
    segments: mockSegments,
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    useStudyStore.getState().reset();
    vi.spyOn(apiClient, 'createSession').mockImplementation(async id => ({ id: `session-${id}`, segment_id: id, hinted_display_indices: [], answer_revealed: false, last_input: '', created_at: '2026-10-28' }));
  });

  it('restores last_segment_id on opening and updates progress on navigation', async () => {
    vi.spyOn(apiClient, 'getVideo').mockResolvedValue(mockVideoDetail);
    const updateProgressSpy = vi
      .spyOn(apiClient, 'updateVideoProgress')
      .mockResolvedValue({
        last_segment_id: 501,
        last_opened_at: new Date().toISOString(),
      });

    const handleBack = vi.fn();
    renderWithQueryClient(<StudyPage videoId={5} onBackToLibrary={handleBack} />);

    // Wait for video title to be displayed
    expect(await screen.findByText('Me at the zoo - Practice Audio Clip')).toBeInTheDocument();

    // Verify last_segment_id (502) is restored: "Sentence 2 of 2"
    expect(screen.getByText('Sentence 2 of 2')).toBeInTheDocument();

    // Verify progress bar shows "1/2 completed" and "50%"
    expect(screen.getByText('1/2 completed')).toBeInTheDocument();
    expect(screen.getByText('50%')).toBeInTheDocument();

    // Navigate to previous segment (Sentence 1, id 501)
    const prevBtn = screen.getByRole('button', { name: /previous sentence/i });
    fireEvent.click(prevBtn);

    // Position updates to "Sentence 1 of 2"
    expect(screen.getByText('Sentence 1 of 2')).toBeInTheDocument();

    // Verifies progress update was called with segment ID 501
    await waitFor(() => {
      expect(updateProgressSpy).toHaveBeenCalledWith(5, 501);
    });
  });

  it('preserves and restores draft per segment during workspace navigation', async () => {
    vi.spyOn(apiClient, 'getVideo').mockResolvedValue(mockVideoDetail);
    vi.spyOn(apiClient, 'updateVideoProgress').mockResolvedValue({
      last_segment_id: 501,
      last_opened_at: new Date().toISOString(),
    });

    renderWithQueryClient(<StudyPage videoId={5} onBackToLibrary={vi.fn()} />);
    await screen.findByText('Sentence 2 of 2');

    const textarea = () => screen.getByRole('textbox',{name:'Type what you hear'});

    // Type a draft for Sentence 2
    fireEvent.change(textarea(), { target: { value: 'Draft for sentence two' } });
    expect(textarea()).toHaveValue('Draft for sentence two');

    // Navigate to Sentence 1
    const prevBtn = screen.getByRole('button', { name: /previous sentence/i });
    fireEvent.click(prevBtn);
    expect(screen.getByText('Sentence 1 of 2')).toBeInTheDocument();
    expect(textarea()).toHaveValue('');

    // Type draft for Sentence 1
    fireEvent.change(textarea(), { target: { value: 'Sentence one draft' } });
    expect(textarea()).toHaveValue('Sentence one draft');

    // Navigate back to Sentence 2 and verify draft was restored
    const nextBtn = screen.getByRole('button', { name: /next sentence/i });
    fireEvent.click(nextBtn);
    expect(screen.getByText('Sentence 2 of 2')).toBeInTheDocument();
    expect(textarea()).toHaveValue('Draft for sentence two');
  });

  it('renders disabled action buttons with clear tooltip reasons', async () => {
    vi.spyOn(apiClient, 'getVideo').mockResolvedValue(mockVideoDetail);
    renderWithQueryClient(<StudyPage videoId={5} onBackToLibrary={vi.fn()} />);

    await screen.findByText('Me at the zoo - Practice Audio Clip');

    // Player controls (VideoPlayer) Play button is initially disabled while player initializes
    const playBtn = screen.getByRole('button', { name: /play video/i });
    expect(playBtn).toBeDisabled();

    // "Check" button disabled when input is empty with explanation tooltip
    const checkBtn = screen.getByRole('button', { name: /check sentence/i });
    expect(checkBtn).toBeDisabled();
    expect(checkBtn).toHaveAttribute('title', 'Type what you hear before checking');

    // "Clear" button disabled when draft is empty
    const clearBtn = screen.getByRole('button', { name: /clear draft/i });
    expect(clearBtn).toBeDisabled();
    expect(clearBtn).toHaveAttribute('title', 'Draft is currently empty');
  });

  it('blocks segment navigation when audio recording is active', async () => {
    vi.spyOn(apiClient, 'getVideo').mockResolvedValue(mockVideoDetail);
    renderWithQueryClient(<StudyPage videoId={5} onBackToLibrary={vi.fn()} />);

    await screen.findByText('Sentence 2 of 2');

    // Simulate active recording in store
    act(() => {
      useStudyStore.getState().setIsRecording(true);
    });

    // Try navigating to Sentence 1 via previous button
    const prevBtn = screen.getByRole('button', { name: /previous sentence/i });
    fireEvent.click(prevBtn);

    // Warning modal appears
    expect(screen.getByText('Audio Recording in Progress')).toBeInTheDocument();
    expect(
      screen.getByText(/Navigating to another sentence right now will discard your active audio capture/i)
    ).toBeInTheDocument();

    // Still on Sentence 2 of 2
    expect(screen.getByText('Sentence 2 of 2')).toBeInTheDocument();

    // Click "Keep Recording"
    const keepRecordingBtn = screen.getByRole('button', { name: /keep recording/i });
    fireEvent.click(keepRecordingBtn);
    expect(screen.queryByText('Audio Recording in Progress')).not.toBeInTheDocument();
  });

  it('prevents opening tutor drawer before unlock and enables explain button after reveal or completion', async () => {
    vi.spyOn(apiClient, 'getVideo').mockResolvedValue(mockVideoDetail);
    renderWithQueryClient(<StudyPage videoId={5} onBackToLibrary={vi.fn()} />);

    // Sentence 2 is initially active (incomplete, not revealed)
    await screen.findByText('Sentence 2 of 2');

    const explainBtn = screen.getByRole('button', { name: /explain sentence/i });
    // Inactive / locked state
    expect(explainBtn).toBeDisabled();
    expect(explainBtn).toHaveAttribute(
      'title',
      'Complete or reveal sentence to unlock tutor explanation'
    );

    // Simulate completion or reveal of segment 502
    act(() => {
      useStudyStore.getState().updateSegment(502, { revealed: true });
    });

    // Button becomes enabled
    expect(explainBtn).not.toBeDisabled();
    expect(explainBtn).toHaveAttribute(
      'title',
      'Explain sentence grammar and vocabulary with AI tutor'
    );

    // Clicking button opens the drawer
    fireEvent.click(explainBtn);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/Contextual Grammar Tutor/i)).toBeInTheDocument();
  });

  it('changes activities while preserving the written draft and keeping extra tools optional', async () => {
    vi.spyOn(apiClient, 'getVideo').mockResolvedValue(mockVideoDetail);
    renderWithQueryClient(<StudyPage videoId={5} onBackToLibrary={vi.fn()} />);
    const draft = await screen.findByLabelText('Type what you hear');
    fireEvent.change(draft, { target: { value: 'My unfinished answer' } });
    expect(screen.queryByRole('region', { name: 'British Study Inspector' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: '1. Listen' }));
    expect(screen.getByRole('heading', { name: 'Listening' })).toBeVisible();
    expect(draft).not.toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Open dictation' }));
    expect(draft).toBeVisible();
    expect(draft).toHaveValue('My unfinished answer');
    fireEvent.click(screen.getByRole('tab', { name: '3. Speak' }));
    expect(screen.queryByText('STEP 03 · FIND YOUR VOICE')).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Shadowing studio locked' })).toBeVisible();
  });

  it('finishes the requested activity change after the recording is discarded', async () => {
    vi.spyOn(apiClient, 'getVideo').mockResolvedValue(mockVideoDetail);
    renderWithQueryClient(<StudyPage videoId={5} onBackToLibrary={vi.fn()} />);
    await screen.findByText('Sentence 2 of 2');
    act(() => useStudyStore.getState().setIsRecording(true));
    fireEvent.click(screen.getByRole('tab', { name: '1. Listen' }));
    expect(screen.getByRole('tab', { name: '2. Write' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Stop Recording & Discard' }));
    expect(screen.getByRole('heading', { name: 'Listening' })).toBeVisible();
    expect(useStudyStore.getState().isRecording).toBe(false);
  });

  it('opens a fresh video directly in dictation', async () => {
    vi.spyOn(apiClient, 'getVideo').mockResolvedValue({ ...mockVideoDetail, last_segment_id: null, completed_count: 0, segments: mockSegments.map(s => ({ ...s, completed: false, revealed: false, shadowing_unlocked: false })) });
    renderWithQueryClient(<StudyPage videoId={5} onBackToLibrary={vi.fn()} />);
    expect(await screen.findByLabelText('Type what you hear')).toBeVisible();
    expect(screen.getByRole('tab', {name: '2. Write'})).toHaveAttribute('aria-selected','true');
  });

  it('limits optional subtitles to unlocked sentences and hides them while retrying', async () => {
    vi.spyOn(apiClient, 'getVideo').mockResolvedValue(mockVideoDetail);
    vi.spyOn(apiClient, 'updateVideoProgress').mockResolvedValue({last_segment_id:501,last_opened_at:'2026-01-01'});
    useReading.getState().change({subtitles:true});
    const page=renderWithQueryClient(<StudyPage videoId={5} onBackToLibrary={vi.fn()}/>);
    await screen.findByText('Sentence 2 of 2');
    const subtitle=()=>page.container.querySelector('.clip-subtitle');
    expect(subtitle()).toBeNull();
    fireEvent.click(screen.getByRole('button',{name:/previous sentence/i}));
    expect(subtitle()).toHaveTextContent('First practice sentence.');
    act(()=>useStudyStore.getState().setRetryingSegmentId(501));
    expect(subtitle()).toBeNull();
    act(()=>useReading.getState().change(defaults));
  });

  it('preserves the active sentence and draft after correction without automatically grading the new reference', async () => {
    const text = 'We could have caught the bug earlier.';
    vi.spyOn(apiClient, 'getVideo').mockResolvedValue(mockVideoDetail);
    const save = vi.spyOn(apiClient, 'correctTranscript').mockResolvedValue({
      ...mockVideoDetail, segments: [mockSegments[0], {...mockSegments[1], text}],
    });
    const check = vi.spyOn(apiClient, 'checkDictation');
    renderWithQueryClient(<StudyPage videoId={5} onBackToLibrary={vi.fn()}/>);
    const input = await screen.findByLabelText('Type what you hear');
    // jsdom lacks native modal methods. Scope this shim to the test instance.
    const dialog = document.querySelector('dialog')!;
    dialog.showModal = () => { dialog.open = true; };
    dialog.close = () => { dialog.open = false; };
    fireEvent.change(input, {target: {value: text}});
    fireEvent.click(screen.getByRole('button', {name: 'Correct transcript'}));
    expect(dialog.open).toBe(true);
    fireEvent.change(screen.getByLabelText('Sentence'), {target: {value: text}});
    fireEvent.click(screen.getByRole('button', {name: 'Save correction'}));
    await waitFor(() => expect(useStudyStore.getState().video?.segments[1].text).toEqual(text));
    expect(save).toHaveBeenCalledWith(502, mockSegments[1].text, text);
    expect(useStudyStore.getState().activeSegmentId).toBe(502);
    expect(screen.getByLabelText('Type what you hear')).toHaveValue(text);
    expect(check).not.toHaveBeenCalled();
  });

  it('does not display a previously opened video when the next video fails', async () => {
    useStudyStore.getState().setVideo(mockVideoDetail);
    vi.spyOn(apiClient, 'getVideo').mockRejectedValue(new Error('Video unavailable'));
    renderWithQueryClient(<StudyPage videoId={999} onBackToLibrary={vi.fn()} />);
    expect(await screen.findByText('Video unavailable')).toBeInTheDocument();
    expect(screen.queryByText(mockVideoDetail.title)).not.toBeInTheDocument();
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
  });
  it('dismisses study notes outside or with Escape while preserving inside clicks', async () => {
    vi.spyOn(apiClient, 'getVideo').mockResolvedValue(mockVideoDetail);
    renderWithQueryClient(<StudyPage videoId={5} onBackToLibrary={vi.fn()} />);
    const toggle = await screen.findByRole('button', { name: 'Vocabulary & study notes' });
    fireEvent.click(toggle);
    const notes = screen.getByRole('region', { name: 'British Study Inspector' });
    fireEvent.pointerDown(notes);
    expect(notes).toBeInTheDocument();
    fireEvent.pointerDown(screen.getByLabelText('Type what you hear'));
    expect(screen.queryByRole('region', { name: 'British Study Inspector' })).toBeNull();
    fireEvent.click(toggle);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('region', { name: 'British Study Inspector' })).toBeNull();
  });

  it('keeps the underlying draft, step and sentence while the atlas owns the keyboard', async () => {
    vi.spyOn(apiClient, 'getVideo').mockResolvedValue(mockVideoDetail);
    const progress = vi.spyOn(apiClient, 'updateVideoProgress').mockResolvedValue({last_segment_id:502,last_opened_at:'2026-11-29'});
    const {rerender} = renderWithQueryClient(<StudyPage videoId={5} onBackToLibrary={vi.fn()} />);
    const draft = await screen.findByLabelText('Type what you hear');
    fireEvent.change(draft, {target:{value:'my draft'}});
    await waitFor(() => expect(progress).toHaveBeenCalled());
    progress.mockClear();
    rerender(<StudyPage videoId={5} suspended onBackToLibrary={vi.fn()} />);
    fireEvent.keyDown(window,{altKey:true, key:'ArrowLeft'});
    expect(useStudyStore.getState().activeSegmentId).toBe(502);
    expect(useStudyStore.getState().activeStep).toBe('dictate');
    expect(draft).toHaveValue('my draft');
    expect(progress).not.toHaveBeenCalled();
  });

  it('opens a fresh mistake review and defers oral history until Speak', async () => {
    vi.spyOn(apiClient, 'getVideo').mockResolvedValue(mockVideoDetail);
    vi.spyOn(apiClient, 'getMistakes').mockResolvedValue({segment_ids:[501]});
    const history=vi.spyOn(apiClient, 'getShadowingAttempts').mockResolvedValue({items:[],total:0});
    renderWithQueryClient(<StudyPage videoId={5} onBackToLibrary={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button',{name:'Practise my mistakes'}));
    expect(await screen.findByText('Review 1 of 1')).toBeVisible();
    expect(useStudyStore.getState().retryingSegmentId).toBe(501);
    expect(history).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button',{name:'Finish review'}));
    expect(await screen.findByText('Review finished.')).toBeVisible();
  });

  it('opens docked Sentence explanation tab on wide desktop when Explain this sentence is clicked', async () => {
    const origMatchMedia = window.matchMedia;
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('min-width: 1280px'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    vi.spyOn(apiClient, 'getVideo').mockResolvedValue(mockVideoDetail);
    vi.spyOn(apiClient, 'explainSegment').mockResolvedValue({
      segment_id: 502,
      language: 'en',
      spanish_translation: 'Paraphrase',
      contextual_meaning: 'Context note',
      key_vocabulary: [],
      connected_speech: [],
      example: { sentence: 'Example.', explanation: 'Note.' },
      cached: false,
      provider: 'gemini',
      model: 'gemini-2.5-flash',
    });
    try {
      renderWithQueryClient(<StudyPage videoId={5} onBackToLibrary={vi.fn()} />);
      await screen.findByText('Sentence 2 of 2');
      act(() => {
        useStudyStore.getState().updateSegment(502, { revealed: true });
      });
      fireEvent.click(screen.getByRole('button', { name: /explain sentence/i }));
      const inspector = await screen.findByRole('region', { name: 'British Study Inspector' });
      expect(inspector).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: /Sentence explanation/i })).toHaveAttribute('aria-selected', 'true');
      expect(screen.queryByRole('dialog')).toBeNull();
    } finally {
      window.matchMedia = origMatchMedia;
    }
  });

  it('shows listening speed and loop quick controls on step 1', async () => {
    vi.spyOn(apiClient, 'getVideo').mockResolvedValue(mockVideoDetail);
    renderWithQueryClient(<StudyPage videoId={5} onBackToLibrary={vi.fn()} />);
    await screen.findByText('Sentence 2 of 2');
    fireEvent.click(screen.getByRole('tab', { name: '1. Listen' }));
    expect(screen.getByRole('radiogroup', { name: 'Listening speed' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Loop' })).toBeInTheDocument();
  });
});

