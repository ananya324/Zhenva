import axios from "axios";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://localhost:5000/api",
  timeout: 90000, // image checks can take a while, but never hang forever
});

export async function checkText(text, language) {
  const { data } = await api.post("/check/text", { text, language });
  return data;
}

export async function checkImage(file, language) {
  const form = new FormData();
  form.append("language", language); // text fields before the file
  form.append("image", file);
  const { data } = await api.post("/check/image", form);
  return data;
}

export async function checkVideo(url, language) {
  const { data } = await api.post("/check/video", { url, language });
  return data;
}

export async function getJobStatus(jobId) {
  const { data } = await api.get(`/check/video/job/${encodeURIComponent(jobId)}`);
  return data;
}
