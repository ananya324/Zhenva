import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, render, screen, act, fireEvent, waitFor } from "@testing-library/react";

vi.mock("../services/api", () => ({
  checkText: vi.fn(),
  checkImage: vi.fn(),
  checkVideo: vi.fn(),
  getJobStatus: vi.fn(),
}));
import * as api from "../services/api";
import { useJobPoller } from "../hooks/useJobPoller";
import Home from "../pages/Home";
import Result from "../pages/Result";
import VideoInput from "../components/VideoInput";
import { t } from "../utils/translations";
import translations from "../utils/translations";

const RESULT = { overallVerdict: "FALSE", overallExplanation: "Not true.", sources: ["https://who.int/a", "javascript:alert(1)"], checkedAt: new Date().toISOString() };

beforeEach(() => { vi.useFakeTimers({ shouldAdvanceTime: true }); vi.clearAllMocks(); localStorage.clear(); });
afterEach(() => vi.useRealTimers());

describe("useJobPoller", () => {
  test("returns result when done, and does not leak it to the next job", async () => {
    api.getJobStatus.mockResolvedValue({ status: "done", result: RESULT });
    const { result, rerender } = renderHook(({ id }) => useJobPoller(id), { initialProps: { id: "a" } });
    await act(() => vi.advanceTimersByTimeAsync(3100));
    expect(result.current.result).toEqual(RESULT);

    rerender({ id: null });
    expect(result.current.result).toBeNull();
    rerender({ id: "b" });
    expect(result.current.result).toBeNull();
    expect(result.current.status).toBe("pending");
  });

  test("failed job exposes the error and stops polling", async () => {
    api.getJobStatus.mockResolvedValue({ status: "failed", error: "no captions" });
    const { result } = renderHook(() => useJobPoller("a"));
    await act(() => vi.advanceTimersByTimeAsync(3100));
    expect(result.current.error).toBe("no captions");
    const calls = api.getJobStatus.mock.calls.length;
    await act(() => vi.advanceTimersByTimeAsync(10000));
    expect(api.getJobStatus.mock.calls.length).toBe(calls);
  });

  test("tolerates a brief network failure, gives up after 3", async () => {
    api.getJobStatus.mockRejectedValueOnce(new Error("net")).mockResolvedValueOnce({ status: "processing" }).mockRejectedValue(new Error("net"));
    const { result } = renderHook(() => useJobPoller("a"));
    await act(() => vi.advanceTimersByTimeAsync(3100));
    expect(result.current.error).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(3100));
    expect(result.current.status).toBe("processing");
    await act(() => vi.advanceTimersByTimeAsync(10000));
    expect(result.current.error).toBe("Could not reach server.");
  });

  test("times out after 5 minutes of 'processing'", async () => {
    api.getJobStatus.mockResolvedValue({ status: "processing" });
    const { result } = renderHook(() => useJobPoller("a"));
    await act(() => vi.advanceTimersByTimeAsync(5 * 60 * 1000 + 7000));
    expect(result.current.error).toMatch(/too long/);
  });
});

describe("Home", () => {
  test("video flow shows the result, and 'Check Another' really returns to the form", async () => {
    api.checkVideo.mockResolvedValue({ jobId: "j1" });
    api.getJobStatus.mockResolvedValue({ status: "done", result: RESULT });
    render(<Home language="english" onChangeLanguage={() => {}} />);

    fireEvent.click(screen.getByText("Video"));
    fireEvent.change(screen.getByPlaceholderText(/Paste YouTube/), { target: { value: "https://youtu.be/abcdefgh" } });
    fireEvent.click(screen.getByText("Check Now"));
    await waitFor(() => expect(api.checkVideo).toHaveBeenCalled());
    await act(async () => {}); // let the jobId state settle so polling has started
    await act(() => vi.advanceTimersByTimeAsync(3100));
    await screen.findByText("This is False");

    fireEvent.click(screen.getAllByText("Check Another")[0]);
    // the old bug: the stale job result popped straight back up here
    await screen.findByText("Fact-check anything in seconds");
    expect(screen.queryByText("This is False")).toBeNull();
  });

  test("text error from the API is shown", async () => {
    api.checkText.mockRejectedValue({ response: { data: { error: "Text is too short" } } });
    render(<Home language="english" onChangeLanguage={() => {}} />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "long enough text here" } });
    fireEvent.click(screen.getByText("Check Now"));
    await screen.findByText("Text is too short");
  });

  test("loader uses the chosen language while checking", async () => {
    let resolve; api.checkText.mockReturnValue(new Promise((r) => (resolve = r)));
    render(<Home language="hindi" onChangeLanguage={() => {}} />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "long enough text here" } });
    fireEvent.click(screen.getByText(t("hindi", "checkNow")));
    await screen.findByText(t("hindi", "loaderText"));
    resolve(RESULT);
  });
});

describe("Result", () => {
  test("shows the verdict in the user's own language (not always Hindi) and only http sources", () => {
    render(<Result result={RESULT} language="tamil" onReset={() => {}} />);
    expect(screen.getByText(t("tamil", "verdictFALSE"))).toBeTruthy();
    expect(screen.queryByText(t("hindi", "verdictFALSE"))).toBeNull();
    expect(screen.getByText("https://who.int/a")).toBeTruthy();
    expect(screen.queryByText(/javascript:/)).toBeNull();
    expect(screen.getByText(t("tamil", "sourcesLabel"))).toBeTruthy();
  });
  test("unknown verdict falls back to UNVERIFIED", () => {
    render(<Result result={{ ...RESULT, overallVerdict: "WAT" }} language="english" onReset={() => {}} />);
    expect(screen.getByText("Could not verify")).toBeTruthy();
  });
});

describe("VideoInput", () => {
  test("rejects look-alike hosts, accepts real ones", () => {
    const onSubmit = vi.fn();
    render(<VideoInput onSubmit={onSubmit} loading={false} language="english" />);
    const input = screen.getByPlaceholderText(/Paste YouTube/);
    fireEvent.change(input, { target: { value: "https://evil.com/?u=youtube.com" } });
    fireEvent.click(screen.getByText("Check Now"));
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: "https://www.instagram.com/reel/xyz/" } });
    fireEvent.click(screen.getByText("Check Now"));
    expect(onSubmit).toHaveBeenCalledWith("https://www.instagram.com/reel/xyz/");
  });
});

describe("translations", () => {
  test("every language defines every English key", () => {
    const keys = Object.keys(translations.english);
    for (const lang of Object.keys(translations)) {
      const missing = keys.filter((k) => !translations[lang][k]);
      expect(missing, `${lang} missing ${missing}`).toEqual([]);
    }
  });
});
