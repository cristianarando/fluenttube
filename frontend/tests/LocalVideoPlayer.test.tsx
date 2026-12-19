import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { VideoPlayer } from '../src/components/VideoPlayer';

describe('Local video playback', () => {
  beforeEach(() => {
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('uses the local media endpoint without injecting a remote script or iframe', () => {
    const before = document.querySelectorAll('script[src^="http"]').length;
    const { container } = render(<VideoPlayer videoId="local:test" mediaUrl="/api/videos/12/media" startSeconds={1} endSeconds={3} />);
    const video = container.querySelector('video')!;
    expect(video).toHaveAttribute('src', '/api/videos/12/media');
    expect(container.querySelector('iframe')).toBeNull();
    expect(document.querySelectorAll('script[src^="http"]')).toHaveLength(before);
    act(() => fireEvent.loadedMetadata(video));
    expect(screen.getByRole('button', { name: 'Play video' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Play video' }));
    expect(video.play).toHaveBeenCalled();
  });

  it('shows a clear notice when a saved video has no local media', () => {
    const { container } = render(<VideoPlayer videoId="saved-record" />);
    expect(screen.getByRole('alert')).toHaveTextContent('The original media is unavailable');
    expect(screen.getByRole('button', { name: 'Play video' })).toBeDisabled();
    expect(container.querySelector('video, iframe')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('toggles single Play/Pause button and releases the local player on unmount', () => {
    const { container, unmount } = render(<VideoPlayer videoId="local:test" mediaUrl="/api/videos/12/media" />);
    const video = container.querySelector('video')!;
    act(() => fireEvent.loadedMetadata(video));
    expect(screen.queryByRole('button', { name: 'Pause video' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Play video' }));
    act(() => fireEvent.play(video));
    expect(screen.getByRole('button', { name: 'Pause video' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Pause video' }));
    expect(video.pause).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('radio', { name: '0.75x' }));
    expect(video.playbackRate).toBe(0.75);
    unmount();
    expect(video).not.toHaveAttribute('src');
  });
});
