/**
 * Minimal self-contained H.264 (AVC) MP4 Muxer for WebCodecs VideoEncoder.
 * Produces faststart ISO BMFF (.mp4) files (ftyp + moov + mdat) playable in
 * QuickTime, iOS Photos, Safari, Chrome, and VLC.
 */
(function (global) {
  "use strict";

  const TIMESCALE = 30000;

  function strBytes(str) {
    const out = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i);
    return out;
  }

  function concat(...arrays) {
    let total = 0;
    for (const a of arrays) total += a.byteLength;
    const out = new Uint8Array(total);
    let offset = 0;
    for (const a of arrays) {
      out.set(a, offset);
      offset += a.byteLength;
    }
    return out;
  }

  function makeBox(type, ...payloads) {
    let size = 8;
    for (const p of payloads) size += p.byteLength;
    const out = new Uint8Array(size);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, size);
    out.set(strBytes(type), 4);
    let offset = 8;
    for (const p of payloads) {
      out.set(p, offset);
      offset += p.byteLength;
    }
    return out;
  }

  function makeFullBox(type, version, flags, ...payloads) {
    const header = new Uint8Array(4);
    header[0] = version & 0xff;
    header[1] = (flags >>> 16) & 0xff;
    header[2] = (flags >>> 8) & 0xff;
    header[3] = flags & 0xff;
    return makeBox(type, header, ...payloads);
  }

  function u32(val) {
    const b = new Uint8Array(4);
    new DataView(b.buffer).setUint32(0, val >>> 0);
    return b;
  }

  // Fallback Annex-B parser in case a browser emits Annex-B instead of AVCC
  function isAnnexB(bytes) {
    return (
      (bytes.length >= 4 && bytes[0] === 0 && bytes[1] === 0 && bytes[2] === 0 && bytes[3] === 1) ||
      (bytes.length >= 3 && bytes[0] === 0 && bytes[1] === 0 && bytes[2] === 1)
    );
  }

  function splitAnnexBNalus(bytes) {
    const nalus = [];
    let i = 0;
    const len = bytes.length;
    const findStart = (pos) => {
      for (let p = pos; p < len - 2; p++) {
        if (bytes[p] === 0 && bytes[p + 1] === 0) {
          if (bytes[p + 2] === 1) return { index: p, scLen: 3 };
          if (p + 3 < len && bytes[p + 2] === 0 && bytes[p + 3] === 1) return { index: p, scLen: 4 };
        }
      }
      return null;
    };
    let cur = findStart(0);
    while (cur) {
      const start = cur.index + cur.scLen;
      const next = findStart(start);
      const end = next ? next.index : len;
      if (end > start) nalus.push(bytes.subarray(start, end));
      cur = next;
    }
    return nalus;
  }

  function buildAvcCFromSpsPps(spsList, ppsList) {
    const sps0 = spsList[0];
    const parts = [
      new Uint8Array([
        1,        // configurationVersion
        sps0[1],  // AVCProfileIndication
        sps0[2],  // profile_compatibility
        sps0[3],  // AVCLevelIndication
        0xff,     // 6 bits reserved + 2 bits lengthSizeMinusOne (3 -> 4 bytes)
        0xe0 | (spsList.length & 0x1f),
      ]),
    ];
    for (const sps of spsList) {
      const lenBuf = new Uint8Array(2);
      new DataView(lenBuf.buffer).setUint16(0, sps.length);
      parts.push(lenBuf, sps);
    }
    parts.push(new Uint8Array([ppsList.length & 0xff]));
    for (const pps of ppsList) {
      const lenBuf = new Uint8Array(2);
      new DataView(lenBuf.buffer).setUint16(0, pps.length);
      parts.push(lenBuf, pps);
    }
    return concat(...parts);
  }

  class Mp4VideoMuxer {
    constructor({ width, height, fps = 30, totalDurationSec = null }) {
      this.width = width;
      this.height = height;
      this.fps = fps;
      this.totalDurationSec = totalDurationSec;
      this.frameDurationTicks = Math.max(1, Math.round(TIMESCALE / fps));
      this.avcC = null;
      this.samples = []; // Array<{ data: Uint8Array, isKey: boolean, timestampUs: number, durationUs: number }>
      this.totalDataBytes = 0;
    }

    addVideoChunk(chunk, meta) {
      if (!this.avcC && meta && meta.decoderConfig && meta.decoderConfig.description) {
        const desc = meta.decoderConfig.description;
        this.avcC = desc instanceof Uint8Array
          ? new Uint8Array(desc)
          : new Uint8Array(desc instanceof ArrayBuffer ? desc : desc.buffer.slice(desc.byteOffset, desc.byteOffset + desc.byteLength));
      }

      let data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);

      // Defensive Annex-B to AVCC conversion if browser didn't honor avc format
      if (!this.avcC && isAnnexB(data)) {
        const nalus = splitAnnexBNalus(data);
        const sps = [];
        const pps = [];
        const avccParts = [];
        for (const nalu of nalus) {
          const nalType = nalu[0] & 0x1f;
          if (nalType === 7) sps.push(nalu);
          else if (nalType === 8) pps.push(nalu);
          else {
            avccParts.push(u32(nalu.byteLength), nalu);
          }
        }
        if (sps.length && pps.length) {
          this.avcC = buildAvcCFromSpsPps(sps, pps);
        }
        if (avccParts.length) {
          data = concat(...avccParts);
        }
      } else if (this.avcC && isAnnexB(data)) {
        const nalus = splitAnnexBNalus(data);
        const avccParts = [];
        for (const nalu of nalus) {
          const nalType = nalu[0] & 0x1f;
          if (nalType === 7 || nalType === 8) continue;
          avccParts.push(u32(nalu.byteLength), nalu);
        }
        if (avccParts.length) data = concat(...avccParts);
      }

      this.samples.push({
        data,
        isKey: chunk.type === "key",
        timestampUs: Number.isFinite(chunk.timestamp) ? chunk.timestamp : this.samples.length * Math.round(1e6 / this.fps),
        durationUs: chunk.duration && chunk.duration > 0 ? chunk.duration : 0,
      });
      this.totalDataBytes += data.byteLength;
    }

    finalize() {
      if (this.samples.length === 0) {
        throw new Error("No video frames were encoded.");
      }
      if (!this.avcC) {
        throw new Error("Missing H.264 decoder configuration (avcC) from browser encoder.");
      }

      const ftyp = makeBox(
        "ftyp",
        strBytes("isom"),
        u32(512),
        strBytes("isom"),
        strBytes("iso2"),
        strBytes("avc1"),
        strBytes("mp41")
      );

      // Compute exact zero-drift cumulative tick durations (supports VFR & CFR reliably
      // even when browsers omit chunk.duration on EncodedVideoChunk)
      const n = this.samples.length;
      const startTicks = new Array(n);
      for (let i = 0; i < n; i++) {
        startTicks[i] = Math.round((this.samples[i].timestampUs / 1e6) * TIMESCALE);
      }
      const totalEndTicks =
        this.totalDurationSec && this.totalDurationSec > 0
          ? Math.max(startTicks[n - 1] + 1, Math.round(this.totalDurationSec * TIMESCALE))
          : startTicks[n - 1] +
            (this.samples[n - 1].durationUs > 0
              ? Math.max(1, Math.round((this.samples[n - 1].durationUs / 1e6) * TIMESCALE))
              : this.frameDurationTicks);

      let totalDuration = 0;
      const sampleTicks = new Array(n);
      for (let i = 0; i < n; i++) {
        const nextTick = i + 1 < n ? startTicks[i + 1] : totalEndTicks;
        const delta = Math.max(1, nextTick - startTicks[i]);
        sampleTicks[i] = delta;
        totalDuration += delta;
      }

      // Build stts (run-length encoded sample durations)
      const sttsEntries = [];
      for (let i = 0; i < n; i++) {
        const delta = sampleTicks[i];
        const last = sttsEntries[sttsEntries.length - 1];
        if (last && last.delta === delta) {
          last.count++;
        } else {
          sttsEntries.push({ count: 1, delta });
        }
      }
      const sttsBody = new Uint8Array(4 + sttsEntries.length * 8);
      const sttsDv = new DataView(sttsBody.buffer);
      sttsDv.setUint32(0, sttsEntries.length);
      sttsEntries.forEach((e, i) => {
        sttsDv.setUint32(4 + i * 8, e.count);
        sttsDv.setUint32(8 + i * 8, e.delta);
      });
      const stts = makeFullBox("stts", 0, 0, sttsBody);

      // Build stss (1-based keyframe sample numbers)
      const keyIndices = [];
      this.samples.forEach((s, i) => {
        if (s.isKey) keyIndices.push(i + 1);
      });
      const stssBody = new Uint8Array(4 + keyIndices.length * 4);
      const stssDv = new DataView(stssBody.buffer);
      stssDv.setUint32(0, keyIndices.length);
      keyIndices.forEach((k, i) => stssDv.setUint32(4 + i * 4, k));
      const stss = makeFullBox("stss", 0, 0, stssBody);

      // Build stsc (1 sample per chunk)
      const stscBody = new Uint8Array(16);
      const stscDv = new DataView(stscBody.buffer);
      stscDv.setUint32(0, 1); // entry_count
      stscDv.setUint32(4, 1); // first_chunk
      stscDv.setUint32(8, 1); // samples_per_chunk
      stscDv.setUint32(12, 1); // sample_description_index
      const stsc = makeFullBox("stsc", 0, 0, stscBody);

      // Build stsz (sample sizes)
      const stszBody = new Uint8Array(8 + this.samples.length * 4);
      const stszDv = new DataView(stszBody.buffer);
      stszDv.setUint32(0, 0); // variable sample size
      stszDv.setUint32(4, this.samples.length);
      this.samples.forEach((s, i) => stszDv.setUint32(8 + i * 4, s.data.byteLength));
      const stsz = makeFullBox("stsz", 0, 0, stszBody);

      // Build stsd -> avc1 -> (avcC, pasp, colr)
      const avc1Header = new Uint8Array(78);
      const avc1Dv = new DataView(avc1Header.buffer);
      avc1Dv.setUint16(6, 1); // data_reference_index
      avc1Dv.setUint16(24, this.width);
      avc1Dv.setUint16(26, this.height);
      avc1Dv.setUint32(28, 0x00480000); // horizresolution 72 dpi
      avc1Dv.setUint32(32, 0x00480000); // vertresolution 72 dpi
      avc1Dv.setUint16(40, 1); // frame_count
      avc1Dv.setUint16(74, 0x0018); // depth 24-bit
      avc1Dv.setInt16(76, -1); // pre_defined

      const avcCBox = makeBox("avcC", this.avcC);
      const paspBox = makeBox("pasp", u32(1), u32(1));
      const colrPayload = new Uint8Array(11);
      colrPayload.set(strBytes("nclx"), 0);
      const colrDv = new DataView(colrPayload.buffer);
      colrDv.setUint16(4, 1); // BT.709 primaries
      colrDv.setUint16(6, 1); // BT.709 transfer
      colrDv.setUint16(8, 1); // BT.709 matrix
      colrPayload[10] = 0;    // limited range
      const colrBox = makeBox("colr", colrPayload);

      const avc1 = makeBox("avc1", avc1Header, avcCBox, paspBox, colrBox);
      const stsd = makeFullBox("stsd", 0, 0, u32(1), avc1);

      // Build mvhd
      const mvhdBody = new Uint8Array(96);
      const mvhdDv = new DataView(mvhdBody.buffer);
      mvhdDv.setUint32(8, TIMESCALE);
      mvhdDv.setUint32(12, totalDuration);
      mvhdDv.setUint32(16, 0x00010000); // rate 1.0
      mvhdDv.setUint16(20, 0x0100);     // volume 1.0
      mvhdDv.setUint32(32, 0x00010000); // unity matrix
      mvhdDv.setUint32(48, 0x00010000);
      mvhdDv.setUint32(64, 0x40000000);
      mvhdDv.setUint32(92, 2);          // next_track_ID
      const mvhd = makeFullBox("mvhd", 0, 0, mvhdBody);

      // Build tkhd
      const tkhdBody = new Uint8Array(80);
      const tkhdDv = new DataView(tkhdBody.buffer);
      tkhdDv.setUint32(8, 1);           // track_ID
      tkhdDv.setUint32(16, totalDuration);
      tkhdDv.setUint32(36, 0x00010000); // unity matrix
      tkhdDv.setUint32(52, 0x00010000);
      tkhdDv.setUint32(68, 0x40000000);
      tkhdDv.setUint32(72, (this.width << 16) >>> 0);
      tkhdDv.setUint32(76, (this.height << 16) >>> 0);
      const tkhd = makeFullBox("tkhd", 0, 0x000003, tkhdBody);

      // Build mdhd
      const mdhdBody = new Uint8Array(20);
      const mdhdDv = new DataView(mdhdBody.buffer);
      mdhdDv.setUint32(8, TIMESCALE);
      mdhdDv.setUint32(12, totalDuration);
      mdhdDv.setUint16(16, 0x55c4); // 'und'
      const mdhd = makeFullBox("mdhd", 0, 0, mdhdBody);

      // Build hdlr
      const hdlrBody = concat(
        u32(0),
        strBytes("vide"),
        new Uint8Array(12),
        strBytes("VideoHandler\0")
      );
      const hdlr = makeFullBox("hdlr", 0, 0, hdlrBody);

      // Build vmhd & dinf
      const vmhd = makeFullBox("vmhd", 0, 1, new Uint8Array(8));
      const urlBox = makeFullBox("url ", 0, 1);
      const dref = makeFullBox("dref", 0, 0, u32(1), urlBox);
      const dinf = makeBox("dinf", dref);

      // Build stco with placeholder offsets first to measure exact moov size
      const buildMoov = (mdatDataStart) => {
        const stcoBody = new Uint8Array(4 + this.samples.length * 4);
        const stcoDv = new DataView(stcoBody.buffer);
        stcoDv.setUint32(0, this.samples.length);
        let rel = 0;
        this.samples.forEach((s, i) => {
          stcoDv.setUint32(4 + i * 4, (mdatDataStart + rel) >>> 0);
          rel += s.data.byteLength;
        });
        const stco = makeFullBox("stco", 0, 0, stcoBody);
        const stbl = makeBox("stbl", stsd, stts, stss, stsc, stsz, stco);
        const minf = makeBox("minf", vmhd, dinf, stbl);
        const mdia = makeBox("mdia", mdhd, hdlr, minf);
        const trak = makeBox("trak", tkhd, mdia);
        return makeBox("moov", mvhd, trak);
      };

      const dummyMoov = buildMoov(0);
      const mdatHeaderSize = 8;
      const mdatDataStart = ftyp.byteLength + dummyMoov.byteLength + mdatHeaderSize;
      const moov = buildMoov(mdatDataStart);

      const mdatHeader = new Uint8Array(8);
      const mdatDv = new DataView(mdatHeader.buffer);
      mdatDv.setUint32(0, (mdatHeaderSize + this.totalDataBytes) >>> 0);
      mdatHeader.set(strBytes("mdat"), 4);

      const parts = [ftyp, moov, mdatHeader];
      for (const s of this.samples) parts.push(s.data);
      return new Blob(parts, { type: "video/mp4" });
    }
  }

  global.Mp4VideoMuxer = Mp4VideoMuxer;
})(window);
