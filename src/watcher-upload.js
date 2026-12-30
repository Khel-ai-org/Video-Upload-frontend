// Uploads one camera file of a watcher ball: ask scoring for a link, send the
// file straight to S3, then record the key on the ball_videos row.
// Loaded by auto-upload.html as a plain script, and by the tests as a module.
(function (root) {
  async function postJson(step, url, headers, body) {
    const res = await fetch(url, { method: "POST", headers, body: JSON.stringify(body) });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      const reason = payload.error || payload.message;
      throw new Error(`${step} HTTP ${res.status}${reason ? `: ${reason}` : ""}`);
    }
    return payload;
  }

  // Scoring's confirm route rewrites the whole row, so two confirms for one ball
  // at the same time lose a camera. Files still upload in parallel; only the
  // confirms of the same ball take turns.
  const lastConfirm = new Map();
  function confirmInTurn(ballVideoId, confirm) {
    const turn = (lastConfirm.get(ballVideoId) || Promise.resolve()).then(confirm);
    lastConfirm.set(ballVideoId, turn.catch(() => {}));
    return turn;
  }

  async function uploadCamera({ baseUrl, headers, entry, file, putFile, urlFor }) {
    const endpoint = `${baseUrl}/api/v1/matches/${entry.scoringMatchId}/video-upload`;
    const camera = {
      ball_video_id: entry.ballVideoId,
      group: entry.group,
      camera: entry.camera,
    };

    const link = await postJson("start upload", `${endpoint}/init`, headers, {
      ...camera,
      size: file.size,
      content_type: file.type,
    });

    await putFile({
      presignedUrl: link.upload_url,
      filePath: file.path,
      start: 0,
      end: file.size,
      partNumber: 1,
      type: link.content_type,
    });

    // Only now: a key on the row means the file really is in S3.
    const url = urlFor(link.s3_key);
    await confirmInTurn(entry.ballVideoId, () => postJson("confirm upload", endpoint, headers, {
      ...camera,
      relative_path: entry.relativePath,
      s3_key: link.s3_key,
      tag: entry.tag,
      ...(url ? { url } : {}),
    }));
    return link.s3_key;
  }

  if (typeof module === "object" && module.exports) module.exports = { uploadCamera };
  else root.uploadCamera = uploadCamera;
})(globalThis);
