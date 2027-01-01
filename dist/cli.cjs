#!/usr/bin/env node
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJS = (cb, mod) => function __require() {
  try {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  } catch (e) {
    throw mod = 0, e;
  }
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// node_modules/pend/index.js
var require_pend = __commonJS({
  "node_modules/pend/index.js"(exports2, module2) {
    module2.exports = Pend;
    function Pend() {
      this.pending = 0;
      this.max = Infinity;
      this.listeners = [];
      this.waiting = [];
      this.error = null;
    }
    Pend.prototype.go = function(fn) {
      if (this.pending < this.max) {
        pendGo(this, fn);
      } else {
        this.waiting.push(fn);
      }
    };
    Pend.prototype.wait = function(cb) {
      if (this.pending === 0) {
        cb(this.error);
      } else {
        this.listeners.push(cb);
      }
    };
    Pend.prototype.hold = function() {
      return pendHold(this);
    };
    function pendHold(self) {
      self.pending += 1;
      var called = false;
      return onCb;
      function onCb(err) {
        if (called) throw new Error("callback called twice");
        called = true;
        self.error = self.error || err;
        self.pending -= 1;
        if (self.waiting.length > 0 && self.pending < self.max) {
          pendGo(self, self.waiting.shift());
        } else if (self.pending === 0) {
          var listeners = self.listeners;
          self.listeners = [];
          listeners.forEach(cbListener);
        }
      }
      function cbListener(listener) {
        listener(self.error);
      }
    }
    function pendGo(self, fn) {
      fn(pendHold(self));
    }
  }
});

// node_modules/yauzl/fd-slicer.js
var require_fd_slicer = __commonJS({
  "node_modules/yauzl/fd-slicer.js"(exports2) {
    var fs = require("fs");
    var util2 = require("util");
    var stream = require("stream");
    var Readable = stream.Readable;
    var PassThrough = stream.PassThrough;
    var Pend = require_pend();
    var EventEmitter = require("events").EventEmitter;
    exports2.BufferSlicer = BufferSlicer;
    exports2.FdSlicer = FdSlicer;
    util2.inherits(FdSlicer, EventEmitter);
    function FdSlicer(fd) {
      EventEmitter.call(this);
      this.fd = fd;
      this.pend = new Pend();
      this.pend.max = 1;
      this.refCount = 0;
    }
    FdSlicer.prototype.read = function(buffer, offset, length, position, callback) {
      var self = this;
      self.pend.go(function(cb) {
        fs.read(self.fd, buffer, offset, length, position, function(err, bytesRead, buffer2) {
          cb();
          callback(err, bytesRead, buffer2);
        });
      });
    };
    FdSlicer.prototype.createReadStream = function(options2) {
      return new ReadStream(this, options2);
    };
    FdSlicer.prototype.ref = function() {
      this.refCount += 1;
    };
    FdSlicer.prototype.unref = function() {
      var self = this;
      self.refCount -= 1;
      if (self.refCount < 0) throw new Error("invalid unref");
      if (self.refCount > 0) return;
      fs.close(self.fd, onCloseDone);
      function onCloseDone(err) {
        if (err) {
          self.emit("error", err);
        } else {
          self.emit("close");
        }
      }
    };
    util2.inherits(ReadStream, Readable);
    function ReadStream(context, options2) {
      options2 = options2 || {};
      Readable.call(this, options2);
      this.context = context;
      this.context.ref();
      this.start = options2.start || 0;
      this.endOffset = options2.end;
      this.pos = this.start;
    }
    ReadStream.prototype._read = function(n) {
      var self = this;
      var toRead = Math.min(self._readableState.highWaterMark, n);
      if (self.endOffset != null) {
        toRead = Math.min(toRead, self.endOffset - self.pos);
      }
      if (toRead <= 0) {
        self.push(null);
        this._cleanup();
        return;
      }
      self.context.pend.go(function(cb) {
        var buffer = Buffer.allocUnsafe(toRead);
        fs.read(self.context.fd, buffer, 0, toRead, self.pos, function(err, bytesRead) {
          if (err) {
            self.destroy(err);
          } else if (bytesRead === 0) {
            self.push(null);
            self._cleanup();
          } else {
            self.pos += bytesRead;
            self.push(buffer.slice(0, bytesRead));
          }
          cb();
        });
      });
    };
    ReadStream.prototype._destroy = function(err, cb) {
      this._cleanup();
      cb(err);
    };
    ReadStream.prototype._cleanup = function() {
      if (this.context != null) {
        this.context.unref();
        this.context = null;
      }
    };
    util2.inherits(BufferSlicer, EventEmitter);
    function BufferSlicer(buffer) {
      EventEmitter.call(this);
      this.refCount = 0;
      this.buffer = buffer;
    }
    BufferSlicer.prototype.read = function(buffer, offset, length, position, callback) {
      if (!(0 <= offset && offset <= buffer.length)) throw new RangeError("offset outside buffer: 0 <= " + offset + " <= " + buffer.length);
      if (position < 0) throw new RangeError("position is negative: " + position);
      if (offset + length > buffer.length) {
        length = buffer.length - offset;
      }
      if (position + length > this.buffer.length) {
        length = this.buffer.length - position;
      }
      if (length <= 0) {
        setImmediate(function() {
          callback(null, 0);
        });
        return;
      }
      this.buffer.copy(buffer, offset, position, position + length);
      setImmediate(function() {
        callback(null, length);
      });
    };
    BufferSlicer.prototype.createReadStream = function(options2) {
      options2 = options2 || {};
      var readStream = new PassThrough(options2);
      readStream.start = options2.start || 0;
      readStream.endOffset = options2.end;
      readStream.pos = readStream.endOffset || this.buffer.length;
      var entireSlice = this.buffer.slice(readStream.start, readStream.pos);
      var maxChunkSize = 65536;
      var offset = 0;
      while (true) {
        var nextOffset = offset + maxChunkSize;
        if (nextOffset >= entireSlice.length) {
          if (offset < entireSlice.length) {
            readStream.write(entireSlice.slice(offset, entireSlice.length));
          }
          break;
        }
        readStream.write(entireSlice.slice(offset, nextOffset));
        offset = nextOffset;
      }
      readStream.end();
      return readStream;
    };
    BufferSlicer.prototype.ref = function() {
      this.refCount += 1;
    };
    BufferSlicer.prototype.unref = function() {
      this.refCount -= 1;
      if (this.refCount < 0) {
        throw new Error("invalid unref");
      }
    };
  }
});

// node_modules/yauzl/crc32.js
var require_crc32 = __commonJS({
  "node_modules/yauzl/crc32.js"(exports2, module2) {
    var CRC_TABLE = new Int32Array([
      0,
      1996959894,
      3993919788,
      2567524794,
      124634137,
      1886057615,
      3915621685,
      2657392035,
      249268274,
      2044508324,
      3772115230,
      2547177864,
      162941995,
      2125561021,
      3887607047,
      2428444049,
      498536548,
      1789927666,
      4089016648,
      2227061214,
      450548861,
      1843258603,
      4107580753,
      2211677639,
      325883990,
      1684777152,
      4251122042,
      2321926636,
      335633487,
      1661365465,
      4195302755,
      2366115317,
      997073096,
      1281953886,
      3579855332,
      2724688242,
      1006888145,
      1258607687,
      3524101629,
      2768942443,
      901097722,
      1119000684,
      3686517206,
      2898065728,
      853044451,
      1172266101,
      3705015759,
      2882616665,
      651767980,
      1373503546,
      3369554304,
      3218104598,
      565507253,
      1454621731,
      3485111705,
      3099436303,
      671266974,
      1594198024,
      3322730930,
      2970347812,
      795835527,
      1483230225,
      3244367275,
      3060149565,
      1994146192,
      31158534,
      2563907772,
      4023717930,
      1907459465,
      112637215,
      2680153253,
      3904427059,
      2013776290,
      251722036,
      2517215374,
      3775830040,
      2137656763,
      141376813,
      2439277719,
      3865271297,
      1802195444,
      476864866,
      2238001368,
      4066508878,
      1812370925,
      453092731,
      2181625025,
      4111451223,
      1706088902,
      314042704,
      2344532202,
      4240017532,
      1658658271,
      366619977,
      2362670323,
      4224994405,
      1303535960,
      984961486,
      2747007092,
      3569037538,
      1256170817,
      1037604311,
      2765210733,
      3554079995,
      1131014506,
      879679996,
      2909243462,
      3663771856,
      1141124467,
      855842277,
      2852801631,
      3708648649,
      1342533948,
      654459306,
      3188396048,
      3373015174,
      1466479909,
      544179635,
      3110523913,
      3462522015,
      1591671054,
      702138776,
      2966460450,
      3352799412,
      1504918807,
      783551873,
      3082640443,
      3233442989,
      3988292384,
      2596254646,
      62317068,
      1957810842,
      3939845945,
      2647816111,
      81470997,
      1943803523,
      3814918930,
      2489596804,
      225274430,
      2053790376,
      3826175755,
      2466906013,
      167816743,
      2097651377,
      4027552580,
      2265490386,
      503444072,
      1762050814,
      4150417245,
      2154129355,
      426522225,
      1852507879,
      4275313526,
      2312317920,
      282753626,
      1742555852,
      4189708143,
      2394877945,
      397917763,
      1622183637,
      3604390888,
      2714866558,
      953729732,
      1340076626,
      3518719985,
      2797360999,
      1068828381,
      1219638859,
      3624741850,
      2936675148,
      906185462,
      1090812512,
      3747672003,
      2825379669,
      829329135,
      1181335161,
      3412177804,
      3160834842,
      628085408,
      1382605366,
      3423369109,
      3138078467,
      570562233,
      1426400815,
      3317316542,
      2998733608,
      733239954,
      1555261956,
      3268935591,
      3050360625,
      752459403,
      1541320221,
      2607071920,
      3965973030,
      1969922972,
      40735498,
      2617837225,
      3943577151,
      1913087877,
      83908371,
      2512341634,
      3803740692,
      2075208622,
      213261112,
      2463272603,
      3855990285,
      2094854071,
      198958881,
      2262029012,
      4057260610,
      1759359992,
      534414190,
      2176718541,
      4139329115,
      1873836001,
      414664567,
      2282248934,
      4279200368,
      1711684554,
      285281116,
      2405801727,
      4167216745,
      1634467795,
      376229701,
      2685067896,
      3608007406,
      1308918612,
      956543938,
      2808555105,
      3495958263,
      1231636301,
      1047427035,
      2932959818,
      3654703836,
      1088359270,
      936918e3,
      2847714899,
      3736837829,
      1202900863,
      817233897,
      3183342108,
      3401237130,
      1404277552,
      615818150,
      3134207493,
      3453421203,
      1423857449,
      601450431,
      3009837614,
      3294710456,
      1567103746,
      711928724,
      3020668471,
      3272380065,
      1510334235,
      755167117
    ]);
    function crc322(buf) {
      let crc = -1;
      for (let x of buf) {
        crc = CRC_TABLE[(crc ^ x) & 255] ^ crc >>> 8;
      }
      return (crc ^ -1) >>> 0;
    }
    module2.exports = crc322;
  }
});

// node_modules/yauzl/index.js
var require_yauzl = __commonJS({
  "node_modules/yauzl/index.js"(exports2) {
    var fs = require("fs");
    var zlib = require("zlib");
    var fd_slicer = require_fd_slicer();
    var util2 = require("util");
    var EventEmitter = require("events").EventEmitter;
    var Transform = require("stream").Transform;
    var PassThrough = require("stream").PassThrough;
    var Writable = require("stream").Writable;
    var crc322 = typeof zlib.crc32 === "function" ? zlib.crc32 : require_crc32();
    exports2.open = open6;
    exports2.fromFd = fromFd;
    exports2.fromBuffer = fromBuffer;
    exports2.fromRandomAccessReader = fromRandomAccessReader;
    exports2.openPromise = openPromise3;
    exports2.fromFdPromise = fromFdPromise;
    exports2.fromBufferPromise = fromBufferPromise;
    exports2.fromRandomAccessReaderPromise = fromRandomAccessReaderPromise;
    exports2.dosDateTimeToDate = dosDateTimeToDate;
    exports2.getFileNameLowLevel = getFileNameLowLevel;
    exports2.validateFileName = validateFileName;
    exports2.parseExtraFields = parseExtraFields;
    exports2.ZipFile = ZipFile;
    exports2.Entry = Entry;
    exports2.LocalFileHeader = LocalFileHeader;
    exports2.RandomAccessReader = RandomAccessReader;
    function openPromise3(path, options2) {
      return new Promise((resolve5, reject) => {
        open6(path, { ...options2, lazyEntries: true }, function(err, zipfile) {
          if (err) return reject(err);
          resolve5(zipfile);
        });
      });
    }
    function fromFdPromise(fd, options2) {
      return new Promise((resolve5, reject) => {
        fromFd(fd, { ...options2, lazyEntries: true }, function(err, zipfile) {
          if (err) return reject(err);
          resolve5(zipfile);
        });
      });
    }
    function fromBufferPromise(buffer, options2) {
      return new Promise((resolve5, reject) => {
        fromBuffer(buffer, { ...options2, lazyEntries: true }, function(err, zipfile) {
          if (err) return reject(err);
          resolve5(zipfile);
        });
      });
    }
    function fromRandomAccessReaderPromise(reader, totalSize, options2) {
      return new Promise((resolve5, reject) => {
        fromRandomAccessReader(reader, totalSize, { ...options2, lazyEntries: true }, function(err, zipfile) {
          if (err) return reject(err);
          resolve5(zipfile);
        });
      });
    }
    function open6(path, options2, callback) {
      if (typeof options2 === "function") {
        callback = options2;
        options2 = null;
      }
      if (options2 == null) options2 = {};
      if (options2.autoClose == null) options2.autoClose = true;
      if (options2.lazyEntries == null) options2.lazyEntries = false;
      if (options2.decodeStrings == null) options2.decodeStrings = true;
      if (options2.validateEntrySizes == null) options2.validateEntrySizes = true;
      if (options2.strictFileNames == null) options2.strictFileNames = false;
      if (callback == null) callback = defaultCallback;
      fs.open(path, "r", function(err, fd) {
        if (err) return callback(err);
        fromFd(fd, options2, function(err2, zipfile) {
          if (err2) fs.close(fd, defaultCallback);
          callback(err2, zipfile);
        });
      });
    }
    function fromFd(fd, options2, callback) {
      if (typeof options2 === "function") {
        callback = options2;
        options2 = null;
      }
      if (options2 == null) options2 = {};
      if (options2.autoClose == null) options2.autoClose = false;
      if (options2.lazyEntries == null) options2.lazyEntries = false;
      if (options2.decodeStrings == null) options2.decodeStrings = true;
      if (options2.validateEntrySizes == null) options2.validateEntrySizes = true;
      if (options2.strictFileNames == null) options2.strictFileNames = false;
      if (callback == null) callback = defaultCallback;
      fs.fstat(fd, function(err, stats) {
        if (err) return callback(err);
        var reader = new fd_slicer.FdSlicer(fd);
        fromRandomAccessReader(reader, stats.size, options2, callback);
      });
    }
    function fromBuffer(buffer, options2, callback) {
      if (typeof options2 === "function") {
        callback = options2;
        options2 = null;
      }
      if (options2 == null) options2 = {};
      options2.autoClose = false;
      if (options2.lazyEntries == null) options2.lazyEntries = false;
      if (options2.decodeStrings == null) options2.decodeStrings = true;
      if (options2.validateEntrySizes == null) options2.validateEntrySizes = true;
      if (options2.strictFileNames == null) options2.strictFileNames = false;
      var reader = new fd_slicer.BufferSlicer(buffer);
      fromRandomAccessReader(reader, buffer.length, options2, callback);
    }
    function fromRandomAccessReader(reader, totalSize, options2, callback) {
      if (typeof options2 === "function") {
        callback = options2;
        options2 = null;
      }
      if (options2 == null) options2 = {};
      if (options2.autoClose == null) options2.autoClose = true;
      if (options2.lazyEntries == null) options2.lazyEntries = false;
      if (options2.decodeStrings == null) options2.decodeStrings = true;
      var decodeStrings = !!options2.decodeStrings;
      if (options2.validateEntrySizes == null) options2.validateEntrySizes = true;
      if (options2.strictFileNames == null) options2.strictFileNames = false;
      if (callback == null) callback = defaultCallback;
      if (typeof totalSize !== "number") throw new Error("expected totalSize parameter to be a number");
      if (totalSize > Number.MAX_SAFE_INTEGER) {
        throw new Error("zip file too large. only file sizes up to 2^52 are supported due to JavaScript's Number type being an IEEE 754 double.");
      }
      reader.ref();
      var eocdrWithoutCommentSize = 22;
      var zip64EocdlSize = 20;
      var maxCommentSize = 65535;
      var bufferSize = Math.min(zip64EocdlSize + eocdrWithoutCommentSize + maxCommentSize, totalSize);
      var buffer = newBuffer(bufferSize);
      var bufferReadStart = totalSize - buffer.length;
      readAndAssertNoEof(reader, buffer, 0, bufferSize, bufferReadStart, function(err) {
        if (err) return callback(err);
        for (var i = bufferSize - eocdrWithoutCommentSize; i >= 0; i -= 1) {
          if (buffer.readUInt32LE(i) !== 101010256) continue;
          var eocdrBuffer = buffer.subarray(i);
          var diskNumber = eocdrBuffer.readUInt16LE(4);
          var entryCount = eocdrBuffer.readUInt16LE(10);
          var centralDirectoryOffset = eocdrBuffer.readUInt32LE(16);
          var commentLength = eocdrBuffer.readUInt16LE(20);
          var expectedCommentLength = eocdrBuffer.length - eocdrWithoutCommentSize;
          if (commentLength !== expectedCommentLength) {
            return callback(new Error("Invalid comment length. Expected: " + expectedCommentLength + ". Found: " + commentLength + ". Are there extra bytes at the end of the file? Or is the end of central dir signature `PK\u263A\u263B` in the comment?"));
          }
          var comment = decodeStrings ? decodeBuffer(eocdrBuffer.subarray(22), false) : eocdrBuffer.subarray(22);
          if (i - zip64EocdlSize >= 0 && buffer.readUInt32LE(i - zip64EocdlSize) === 117853008) {
            var zip64EocdlBuffer = buffer.subarray(i - zip64EocdlSize, i - zip64EocdlSize + zip64EocdlSize);
            var zip64EocdrOffset = readUInt64LE(zip64EocdlBuffer, 8);
            var zip64EocdrBuffer = newBuffer(56);
            return readAndAssertNoEof(reader, zip64EocdrBuffer, 0, zip64EocdrBuffer.length, zip64EocdrOffset, function(err2) {
              if (err2) return callback(err2);
              if (zip64EocdrBuffer.readUInt32LE(0) !== 101075792) {
                return callback(new Error("invalid zip64 end of central directory record signature"));
              }
              diskNumber = zip64EocdrBuffer.readUInt32LE(16);
              if (diskNumber !== 0) {
                return callback(new Error("multi-disk zip files are not supported: found disk number: " + diskNumber));
              }
              entryCount = readUInt64LE(zip64EocdrBuffer, 32);
              centralDirectoryOffset = readUInt64LE(zip64EocdrBuffer, 48);
              return callback(null, new ZipFile(reader, centralDirectoryOffset, totalSize, entryCount, comment, options2.autoClose, options2.lazyEntries, decodeStrings, options2.validateEntrySizes, options2.strictFileNames));
            });
          }
          if (diskNumber !== 0) {
            return callback(new Error("multi-disk zip files are not supported: found disk number: " + diskNumber));
          }
          return callback(null, new ZipFile(reader, centralDirectoryOffset, totalSize, entryCount, comment, options2.autoClose, options2.lazyEntries, decodeStrings, options2.validateEntrySizes, options2.strictFileNames));
        }
        callback(new Error("End of central directory record signature not found. Either not a zip file, or file is truncated."));
      });
    }
    util2.inherits(ZipFile, EventEmitter);
    function ZipFile(reader, centralDirectoryOffset, fileSize, entryCount, comment, autoClose, lazyEntries, decodeStrings, validateEntrySizes, strictFileNames) {
      var self = this;
      EventEmitter.call(self);
      self.reader = reader;
      self.reader.on("error", function(err) {
        emitError(self, err);
      });
      self.reader.once("close", function() {
        self.emit("close");
      });
      self.readEntryCursor = centralDirectoryOffset;
      self.fileSize = fileSize;
      self.entryCount = entryCount;
      self.comment = comment;
      self.entriesRead = 0;
      self.autoClose = !!autoClose;
      self.lazyEntries = !!lazyEntries;
      self.decodeStrings = !!decodeStrings;
      self.validateEntrySizes = !!validateEntrySizes;
      self.strictFileNames = !!strictFileNames;
      self.isOpen = true;
      self.emittedError = false;
      self.hasEachEntryBeenCalled = false;
      if (!self.lazyEntries) self._readEntry();
    }
    ZipFile.prototype.close = function() {
      if (!this.isOpen) return;
      this.isOpen = false;
      this.reader.unref();
    };
    function emitErrorAndAutoClose(self, err) {
      if (self.autoClose) self.close();
      emitError(self, err);
    }
    function emitError(self, err) {
      if (self.emittedError) return;
      self.emittedError = true;
      self.emit("error", err);
    }
    ZipFile.prototype.readEntry = function() {
      if (!this.lazyEntries) throw new Error("readEntry() called without lazyEntries:true");
      this._readEntry();
    };
    ZipFile.prototype._readEntry = function() {
      var self = this;
      if (self.entryCount === self.entriesRead) {
        setImmediate(function() {
          if (self.autoClose) self.close();
          if (self.emittedError) return;
          self.emit("end");
        });
        return;
      }
      if (self.emittedError) return;
      var buffer = newBuffer(46);
      readAndAssertNoEof(self.reader, buffer, 0, buffer.length, self.readEntryCursor, function(err) {
        if (err) return emitErrorAndAutoClose(self, err);
        if (self.emittedError) return;
        var entry = new Entry();
        var signature = buffer.readUInt32LE(0);
        if (signature !== 33639248) return emitErrorAndAutoClose(self, new Error("invalid central directory file header signature: 0x" + signature.toString(16)));
        entry.versionMadeBy = buffer.readUInt16LE(4);
        entry.versionNeededToExtract = buffer.readUInt16LE(6);
        entry.generalPurposeBitFlag = buffer.readUInt16LE(8);
        entry.compressionMethod = buffer.readUInt16LE(10);
        entry.lastModFileTime = buffer.readUInt16LE(12);
        entry.lastModFileDate = buffer.readUInt16LE(14);
        entry.crc32 = buffer.readUInt32LE(16);
        entry.compressedSize = buffer.readUInt32LE(20);
        entry.uncompressedSize = buffer.readUInt32LE(24);
        entry.fileNameLength = buffer.readUInt16LE(28);
        entry.extraFieldLength = buffer.readUInt16LE(30);
        entry.fileCommentLength = buffer.readUInt16LE(32);
        entry.internalFileAttributes = buffer.readUInt16LE(36);
        entry.externalFileAttributes = buffer.readUInt32LE(38);
        entry.relativeOffsetOfLocalHeader = buffer.readUInt32LE(42);
        if (entry.generalPurposeBitFlag & 64) return emitErrorAndAutoClose(self, new Error("strong encryption is not supported"));
        self.readEntryCursor += 46;
        buffer = newBuffer(entry.fileNameLength + entry.extraFieldLength + entry.fileCommentLength);
        readAndAssertNoEof(self.reader, buffer, 0, buffer.length, self.readEntryCursor, function(err2) {
          if (err2) return emitErrorAndAutoClose(self, err2);
          if (self.emittedError) return;
          entry.fileNameRaw = buffer.subarray(0, entry.fileNameLength);
          var fileCommentStart = entry.fileNameLength + entry.extraFieldLength;
          entry.extraFieldRaw = buffer.subarray(entry.fileNameLength, fileCommentStart);
          entry.fileCommentRaw = buffer.subarray(fileCommentStart, fileCommentStart + entry.fileCommentLength);
          try {
            entry.extraFields = parseExtraFields(entry.extraFieldRaw);
          } catch (err3) {
            return emitErrorAndAutoClose(self, err3);
          }
          if (self.decodeStrings) {
            var isUtf8 = (entry.generalPurposeBitFlag & 2048) !== 0;
            entry.fileComment = decodeBuffer(entry.fileCommentRaw, isUtf8);
            entry.fileName = getFileNameLowLevel(entry.generalPurposeBitFlag, entry.fileNameRaw, entry.extraFields, self.strictFileNames);
            var errorMessage = validateFileName(entry.fileName);
            if (errorMessage != null) return emitErrorAndAutoClose(self, new Error(errorMessage));
          } else {
            entry.fileComment = entry.fileCommentRaw;
            entry.fileName = entry.fileNameRaw;
          }
          entry.comment = entry.fileComment;
          self.readEntryCursor += buffer.length;
          self.entriesRead += 1;
          for (var i = 0; i < entry.extraFields.length; i++) {
            var extraField = entry.extraFields[i];
            if (extraField.id !== 1) continue;
            var zip64EiefBuffer = extraField.data;
            var index = 0;
            if (entry.uncompressedSize === 4294967295) {
              if (index + 8 > zip64EiefBuffer.length) {
                return emitErrorAndAutoClose(self, new Error("zip64 extended information extra field does not include uncompressed size"));
              }
              entry.uncompressedSize = readUInt64LE(zip64EiefBuffer, index);
              index += 8;
            }
            if (entry.compressedSize === 4294967295) {
              if (index + 8 > zip64EiefBuffer.length) {
                return emitErrorAndAutoClose(self, new Error("zip64 extended information extra field does not include compressed size"));
              }
              entry.compressedSize = readUInt64LE(zip64EiefBuffer, index);
              index += 8;
            }
            if (entry.relativeOffsetOfLocalHeader === 4294967295) {
              if (index + 8 > zip64EiefBuffer.length) {
                return emitErrorAndAutoClose(self, new Error("zip64 extended information extra field does not include relative header offset"));
              }
              entry.relativeOffsetOfLocalHeader = readUInt64LE(zip64EiefBuffer, index);
              index += 8;
            }
            break;
          }
          if (self.validateEntrySizes && entry.compressionMethod === 0) {
            var expectedCompressedSize = entry.uncompressedSize;
            if (entry.isEncrypted()) {
              expectedCompressedSize += 12;
            }
            if (entry.compressedSize !== expectedCompressedSize) {
              var msg = "compressed/uncompressed size mismatch for stored file: " + entry.compressedSize + " != " + entry.uncompressedSize;
              return emitErrorAndAutoClose(self, new Error(msg));
            }
          }
          self.emit("entry", entry);
          if (!self.lazyEntries) self._readEntry();
        });
      });
    };
    ZipFile.prototype.eachEntry = function() {
      const self = this;
      if (!self.lazyEntries) throw new Error("eachEntry() requires lazyEntries: true");
      if (self.hasEachEntryBeenCalled) throw new Error("eachEntry() must only be called once per ZipFile");
      self.hasEachEntryBeenCalled = true;
      let pendingResolveReject = null;
      self.on("entry", onEntry);
      self.on("end", onEnd);
      self.on("error", onError);
      function cleanup() {
        self.removeListener("entry", onEntry);
        self.removeListener("end", onEnd);
        self.removeListener("error", onError);
        if (self.autoClose) self.close();
      }
      function onEntry(entry) {
        let { resolve: resolve5 } = pendingResolveReject;
        pendingResolveReject = null;
        resolve5({ value: entry });
      }
      function onEnd() {
        let { resolve: resolve5 } = pendingResolveReject;
        pendingResolveReject = null;
        cleanup();
        resolve5({ done: true });
      }
      function onError(err) {
        let { reject } = pendingResolveReject;
        pendingResolveReject = null;
        cleanup();
        reject(err);
      }
      return {
        [Symbol.asyncIterator]() {
          return this;
        },
        next() {
          const promise = new Promise((resolve5, reject) => {
            if (pendingResolveReject != null) throw new Error("next() called before previous Promise was resolved.");
            pendingResolveReject = { resolve: resolve5, reject };
          });
          self.readEntry();
          return promise;
        },
        return(value) {
          cleanup();
          return Promise.resolve({ done: true, value });
        },
        throw(value) {
          cleanup();
          return Promise.reject(value);
        }
      };
    };
    ZipFile.prototype.openReadStream = function(entry, options2, callback) {
      var self = this;
      var relativeStart = 0;
      var relativeEnd = entry.compressedSize;
      if (callback == null) {
        callback = options2;
        options2 = null;
      }
      if (options2 == null) {
        options2 = {};
      } else {
        if (options2.decodeFileData === false) {
          if (options2.decrypt != null) {
            throw new Error("cannot use options.decrypt when options.decodeFileData === false");
          }
          if (options2.decompress != null) {
            throw new Error("cannot use options.decompress when options.decodeFileData === false");
          }
        } else {
          if (options2.decrypt != null) {
            if (!entry.isEncrypted()) {
              throw new Error("options.decrypt can only be specified for encrypted entries. See also option decodeFileData.");
            }
            if (options2.decrypt !== false) throw new Error("invalid options.decrypt value: " + options2.decrypt);
            if (entry.isCompressed()) {
              if (options2.decompress !== false) throw new Error("entry is encrypted and compressed, and options.decompress !== false. See also option decodeFileData.");
            }
          }
          if (options2.decompress != null) {
            if (!entry.isCompressed()) {
              throw new Error("options.decompress can only be specified for compressed entries. See also option decodeFileData.");
            }
            if (!(options2.decompress === false || options2.decompress === true)) {
              throw new Error("invalid options.decompress value: " + options2.decompress);
            }
            decompress = options2.decompress;
          }
        }
        if (options2.start != null) {
          relativeStart = options2.start;
          if (relativeStart < 0) throw new Error("options.start < 0");
          if (relativeStart > entry.compressedSize) throw new Error("options.start > entry.compressedSize");
        }
        if (options2.end != null) {
          relativeEnd = options2.end;
          if (relativeEnd < 0) throw new Error("options.end < 0");
          if (relativeEnd > entry.compressedSize) throw new Error("options.end > entry.compressedSize");
          if (relativeEnd < relativeStart) throw new Error("options.end < options.start");
        }
      }
      var rawMode = options2.decodeFileData === false || // Explicitly requested raw.
      (entry.compressionMethod === 0 || // Naturally without compression.
      entry.compressionMethod === 8 && options2.decompress === false) && (!entry.isEncrypted() || // Naturally without encryption.
      options2.decrypt === false);
      if (options2.start != null || options2.end != null) {
        if (!rawMode) throw new Error("start/end range require options.decodeFileData === false for non-trivial encoded entries.");
      }
      if (!self.isOpen) return callback(new Error("closed"));
      if (entry.isEncrypted() && !rawMode) {
        if (options2.decrypt !== false) return callback(new Error("entry is encrypted, and options.decodeFileData !== false"));
      }
      var decompress;
      if (rawMode) {
        decompress = false;
      } else if (entry.compressionMethod === 8) {
        decompress = options2.decodeFileData !== true;
      } else {
        return callback(new Error("unsupported compression method: " + entry.compressionMethod));
      }
      self.readLocalFileHeader(entry, { minimal: true }, function(err, localFileHeader) {
        if (err) return callback(err);
        self.openReadStreamLowLevel(
          localFileHeader.fileDataStart,
          entry.compressedSize,
          relativeStart,
          relativeEnd,
          decompress,
          entry.uncompressedSize,
          callback
        );
      });
    };
    ZipFile.prototype.openReadStreamLowLevel = function(fileDataStart, compressedSize, relativeStart, relativeEnd, decompress, uncompressedSize, callback) {
      var self = this;
      var fileDataEnd = fileDataStart + compressedSize;
      var readStream = self.reader.createReadStream({
        start: fileDataStart + relativeStart,
        end: fileDataStart + relativeEnd
      });
      var endpointStream = readStream;
      if (decompress) {
        var destroyed = false;
        var inflateFilter = zlib.createInflateRaw();
        readStream.on("error", function(err) {
          setImmediate(function() {
            if (!destroyed) inflateFilter.emit("error", err);
          });
        });
        readStream.pipe(inflateFilter);
        if (self.validateEntrySizes) {
          endpointStream = new AssertByteCountStream(uncompressedSize);
          inflateFilter.on("error", function(err) {
            setImmediate(function() {
              if (!destroyed) endpointStream.emit("error", err);
            });
          });
          inflateFilter.pipe(endpointStream);
        } else {
          endpointStream = inflateFilter;
        }
        installDestroyFn(endpointStream, function() {
          destroyed = true;
          if (inflateFilter !== endpointStream) inflateFilter.unpipe(endpointStream);
          readStream.unpipe(inflateFilter);
          readStream.destroy();
        });
      }
      callback(null, endpointStream);
    };
    ZipFile.prototype.readLocalFileHeader = function(entry, options2, callback) {
      var self = this;
      if (callback == null) {
        callback = options2;
        options2 = null;
      }
      if (options2 == null) options2 = {};
      self.reader.ref();
      var buffer = newBuffer(30);
      readAndAssertNoEof(self.reader, buffer, 0, buffer.length, entry.relativeOffsetOfLocalHeader, function(err) {
        try {
          if (err) return callback(err);
          var signature = buffer.readUInt32LE(0);
          if (signature !== 67324752) {
            return callback(new Error("invalid local file header signature: 0x" + signature.toString(16)));
          }
          var fileNameLength = buffer.readUInt16LE(26);
          var extraFieldLength = buffer.readUInt16LE(28);
          var fileDataStart = entry.relativeOffsetOfLocalHeader + 30 + fileNameLength + extraFieldLength;
          if (fileDataStart + entry.compressedSize > self.fileSize) {
            return callback(new Error("file data overflows file bounds: " + fileDataStart + " + " + entry.compressedSize + " > " + self.fileSize));
          }
          if (options2.minimal) {
            return callback(null, { fileDataStart });
          }
          var localFileHeader = new LocalFileHeader();
          localFileHeader.fileDataStart = fileDataStart;
          localFileHeader.versionNeededToExtract = buffer.readUInt16LE(4);
          localFileHeader.generalPurposeBitFlag = buffer.readUInt16LE(6);
          localFileHeader.compressionMethod = buffer.readUInt16LE(8);
          localFileHeader.lastModFileTime = buffer.readUInt16LE(10);
          localFileHeader.lastModFileDate = buffer.readUInt16LE(12);
          localFileHeader.crc32 = buffer.readUInt32LE(14);
          localFileHeader.compressedSize = buffer.readUInt32LE(18);
          localFileHeader.uncompressedSize = buffer.readUInt32LE(22);
          localFileHeader.fileNameLength = fileNameLength;
          localFileHeader.extraFieldLength = extraFieldLength;
          buffer = newBuffer(fileNameLength + extraFieldLength);
          self.reader.ref();
          readAndAssertNoEof(self.reader, buffer, 0, buffer.length, entry.relativeOffsetOfLocalHeader + 30, function(err2) {
            try {
              if (err2) return callback(err2);
              localFileHeader.fileName = buffer.subarray(0, fileNameLength);
              localFileHeader.extraField = buffer.subarray(fileNameLength);
              return callback(null, localFileHeader);
            } finally {
              self.reader.unref();
            }
          });
        } finally {
          self.reader.unref();
        }
      });
    };
    ZipFile.prototype.openReadStreamPromise = function(entry, options2) {
      return new Promise((resolve5, reject) => {
        this.openReadStream(entry, options2, function(err, readStream) {
          if (err) return reject(err);
          resolve5(readStream);
        });
      });
    };
    ZipFile.prototype.openReadStreamLowLevelPromise = function(fileDataStart, compressedSize, relativeStart, relativeEnd, decompress, uncompressedSize) {
      return new Promise((resolve5, reject) => {
        this.openReadStream(fileDataStart, compressedSize, relativeStart, relativeEnd, decompress, uncompressedSize, function(err, readStream) {
          if (err) return reject(err);
          resolve5(readStream);
        });
      });
    };
    ZipFile.prototype.readLocalFileHeaderPromise = function(entry, options2) {
      return new Promise((resolve5, reject) => {
        this.readLocalFileHeader(entry, options2, function(err, localFileHeader) {
          if (err) return reject(err);
          resolve5(localFileHeader);
        });
      });
    };
    function Entry() {
    }
    Entry.prototype.getLastModDate = function(options2) {
      if (options2 == null) options2 = {};
      if (!options2.forceDosFormat) {
        for (var i = 0; i < this.extraFields.length; i++) {
          var extraField = this.extraFields[i];
          if (extraField.id === 21589) {
            var data = extraField.data;
            if (data.length < 5) continue;
            var flags = data[0];
            var HAS_MTIME = 1;
            if (!(flags & HAS_MTIME)) continue;
            var posixTimestamp = data.readInt32LE(1);
            return new Date(posixTimestamp * 1e3);
          } else if (extraField.id === 10) {
            var data = extraField.data;
            if (data.length !== 32) continue;
            if (data.readUInt16LE(4) !== 1) continue;
            if (data.readUInt16LE(6) !== 24) continue;
            var hundredNanoSecondsSince1601 = data.readUInt32LE(8) + 4294967296 * data.readInt32LE(12);
            var millisecondsSince1970 = hundredNanoSecondsSince1601 / 1e4 - 116444736e5;
            return new Date(millisecondsSince1970);
          }
        }
      }
      return dosDateTimeToDate(this.lastModFileDate, this.lastModFileTime, options2.timezone);
    };
    Entry.prototype.canDecodeFileData = function() {
      return !this.isEncrypted() && (this.compressionMethod === 0 || this.compressionMethod === 8);
    };
    Entry.prototype.isEncrypted = function() {
      return (this.generalPurposeBitFlag & 1) !== 0;
    };
    Entry.prototype.isCompressed = function() {
      return this.compressionMethod === 8;
    };
    function LocalFileHeader() {
    }
    function dosDateTimeToDate(date, time, timezone) {
      var day = date & 31;
      var month = (date >> 5 & 15) - 1;
      var year = (date >> 9 & 127) + 1980;
      var millisecond = 0;
      var second = (time & 31) * 2;
      var minute = time >> 5 & 63;
      var hour = time >> 11 & 31;
      if (timezone == null || timezone === "local") {
        return new Date(year, month, day, hour, minute, second, millisecond);
      } else if (timezone === "UTC") {
        return new Date(Date.UTC(year, month, day, hour, minute, second, millisecond));
      } else {
        throw new Error("unrecognized options.timezone: " + options.timezone);
      }
    }
    function getFileNameLowLevel(generalPurposeBitFlag, fileNameBuffer, extraFields, strictFileNames) {
      var fileName = null;
      for (var i = 0; i < extraFields.length; i++) {
        var extraField = extraFields[i];
        if (extraField.id === 28789) {
          if (extraField.data.length < 6) {
            continue;
          }
          if (extraField.data.readUInt8(0) !== 1) {
            continue;
          }
          var oldNameCrc32 = extraField.data.readUInt32LE(1);
          if (crc322(fileNameBuffer) !== oldNameCrc32) {
            continue;
          }
          fileName = decodeBuffer(extraField.data.subarray(5), true);
          break;
        }
      }
      if (fileName == null) {
        var isUtf8 = (generalPurposeBitFlag & 2048) !== 0;
        fileName = decodeBuffer(fileNameBuffer, isUtf8);
      }
      if (!strictFileNames) {
        fileName = fileName.replace(/\\/g, "/");
      }
      return fileName;
    }
    function validateFileName(fileName) {
      if (fileName.indexOf("\\") !== -1) {
        return "invalid characters in fileName: " + fileName;
      }
      if (/^[a-zA-Z]:/.test(fileName) || /^\//.test(fileName)) {
        return "absolute path: " + fileName;
      }
      if (fileName.split("/").indexOf("..") !== -1) {
        return "invalid relative path: " + fileName;
      }
      return null;
    }
    function parseExtraFields(extraFieldBuffer) {
      var extraFields = [];
      var i = 0;
      while (i < extraFieldBuffer.length - 3) {
        var headerId = extraFieldBuffer.readUInt16LE(i + 0);
        var dataSize = extraFieldBuffer.readUInt16LE(i + 2);
        var dataStart = i + 4;
        var dataEnd = dataStart + dataSize;
        if (dataEnd > extraFieldBuffer.length) throw new Error("extra field length exceeds extra field buffer size");
        var dataBuffer = extraFieldBuffer.subarray(dataStart, dataEnd);
        extraFields.push({
          id: headerId,
          data: dataBuffer
        });
        i = dataEnd;
      }
      return extraFields;
    }
    function readAndAssertNoEof(reader, buffer, offset, length, position, callback) {
      if (length === 0) {
        return setImmediate(function() {
          callback(null, newBuffer(0));
        });
      }
      reader.read(buffer, offset, length, position, function(err, bytesRead) {
        if (err) return callback(err);
        if (bytesRead < length) {
          return callback(new Error("unexpected EOF"));
        }
        callback();
      });
    }
    util2.inherits(AssertByteCountStream, Transform);
    function AssertByteCountStream(byteCount) {
      Transform.call(this);
      this.actualByteCount = 0;
      this.expectedByteCount = byteCount;
    }
    AssertByteCountStream.prototype._transform = function(chunk, encoding, cb) {
      this.actualByteCount += chunk.length;
      if (this.actualByteCount > this.expectedByteCount) {
        var msg = "too many bytes in the stream. expected " + this.expectedByteCount + ". got at least " + this.actualByteCount;
        return cb(new Error(msg));
      }
      cb(null, chunk);
    };
    AssertByteCountStream.prototype._flush = function(cb) {
      if (this.actualByteCount < this.expectedByteCount) {
        var msg = "not enough bytes in the stream. expected " + this.expectedByteCount + ". got only " + this.actualByteCount;
        return cb(new Error(msg));
      }
      cb();
    };
    util2.inherits(RandomAccessReader, EventEmitter);
    function RandomAccessReader() {
      EventEmitter.call(this);
      this.refCount = 0;
    }
    RandomAccessReader.prototype.ref = function() {
      this.refCount += 1;
    };
    RandomAccessReader.prototype.unref = function() {
      var self = this;
      self.refCount -= 1;
      if (self.refCount > 0) return;
      if (self.refCount < 0) throw new Error("invalid unref");
      self.close(onCloseDone);
      function onCloseDone(err) {
        if (err) return self.emit("error", err);
        self.emit("close");
      }
    };
    RandomAccessReader.prototype.createReadStream = function(options2) {
      if (options2 == null) options2 = {};
      var start = options2.start;
      var end = options2.end;
      if (start === end) {
        var emptyStream = new PassThrough();
        setImmediate(function() {
          emptyStream.end();
        });
        return emptyStream;
      }
      var stream = this._readStreamForRange(start, end);
      var destroyed = false;
      var refUnrefFilter = new RefUnrefFilter(this);
      stream.on("error", function(err) {
        setImmediate(function() {
          if (!destroyed) refUnrefFilter.emit("error", err);
        });
      });
      installDestroyFn(refUnrefFilter, function() {
        stream.unpipe(refUnrefFilter);
        refUnrefFilter.unref();
        stream.destroy();
      });
      var byteCounter = new AssertByteCountStream(end - start);
      refUnrefFilter.on("error", function(err) {
        setImmediate(function() {
          if (!destroyed) byteCounter.emit("error", err);
        });
      });
      installDestroyFn(byteCounter, function() {
        destroyed = true;
        refUnrefFilter.unpipe(byteCounter);
        refUnrefFilter.destroy();
      });
      return stream.pipe(refUnrefFilter).pipe(byteCounter);
    };
    RandomAccessReader.prototype._readStreamForRange = function(start, end) {
      throw new Error("not implemented");
    };
    RandomAccessReader.prototype.read = function(buffer, offset, length, position, callback) {
      var readStream = this.createReadStream({ start: position, end: position + length });
      var writeStream = new Writable();
      var written = 0;
      writeStream._write = function(chunk, encoding, cb) {
        chunk.copy(buffer, offset + written, 0, chunk.length);
        written += chunk.length;
        cb();
      };
      writeStream.on("finish", callback);
      readStream.on("error", function(error) {
        callback(error);
      });
      readStream.pipe(writeStream);
    };
    RandomAccessReader.prototype.close = function(callback) {
      setImmediate(callback);
    };
    util2.inherits(RefUnrefFilter, PassThrough);
    function RefUnrefFilter(context) {
      PassThrough.call(this);
      this.context = context;
      this.context.ref();
      this.unreffedYet = false;
    }
    RefUnrefFilter.prototype._flush = function(cb) {
      this.unref();
      cb();
    };
    RefUnrefFilter.prototype.unref = function(cb) {
      if (this.unreffedYet) return;
      this.unreffedYet = true;
      this.context.unref();
    };
    var cp437 = "\0\u263A\u263B\u2665\u2666\u2663\u2660\u2022\u25D8\u25CB\u25D9\u2642\u2640\u266A\u266B\u263C\u25BA\u25C4\u2195\u203C\xB6\xA7\u25AC\u21A8\u2191\u2193\u2192\u2190\u221F\u2194\u25B2\u25BC !\"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~\u2302\xC7\xFC\xE9\xE2\xE4\xE0\xE5\xE7\xEA\xEB\xE8\xEF\xEE\xEC\xC4\xC5\xC9\xE6\xC6\xF4\xF6\xF2\xFB\xF9\xFF\xD6\xDC\xA2\xA3\xA5\u20A7\u0192\xE1\xED\xF3\xFA\xF1\xD1\xAA\xBA\xBF\u2310\xAC\xBD\xBC\xA1\xAB\xBB\u2591\u2592\u2593\u2502\u2524\u2561\u2562\u2556\u2555\u2563\u2551\u2557\u255D\u255C\u255B\u2510\u2514\u2534\u252C\u251C\u2500\u253C\u255E\u255F\u255A\u2554\u2569\u2566\u2560\u2550\u256C\u2567\u2568\u2564\u2565\u2559\u2558\u2552\u2553\u256B\u256A\u2518\u250C\u2588\u2584\u258C\u2590\u2580\u03B1\xDF\u0393\u03C0\u03A3\u03C3\xB5\u03C4\u03A6\u0398\u03A9\u03B4\u221E\u03C6\u03B5\u2229\u2261\xB1\u2265\u2264\u2320\u2321\xF7\u2248\xB0\u2219\xB7\u221A\u207F\xB2\u25A0\xA0";
    function decodeBuffer(buffer, isUtf8) {
      if (isUtf8) {
        return buffer.toString("utf8");
      } else {
        var result2 = "";
        for (var i = 0; i < buffer.length; i++) {
          result2 += cp437[buffer[i]];
        }
        return result2;
      }
    }
    function readUInt64LE(buffer, offset) {
      var lower32 = buffer.readUInt32LE(offset);
      var upper32 = buffer.readUInt32LE(offset + 4);
      return upper32 * 4294967296 + lower32;
    }
    var newBuffer;
    if (typeof Buffer.allocUnsafe === "function") {
      newBuffer = function(len) {
        return Buffer.allocUnsafe(len);
      };
    } else {
      newBuffer = function(len) {
        return new Buffer(len);
      };
    }
    function installDestroyFn(stream, fn) {
      if (typeof stream.destroy === "function") {
        stream._destroy = function(err, cb) {
          fn();
          if (cb != null) cb(err);
        };
      } else {
        stream.destroy = fn;
      }
    }
    function defaultCallback(err) {
      if (err) throw err;
    }
  }
});

// src/cli.js
var cli_exports = {};
__export(cli_exports, {
  runAction: () => runAction
});
module.exports = __toCommonJS(cli_exports);
var import_node_util2 = require("node:util");
var import_promises10 = require("node:fs/promises");
var import_node_perf_hooks = require("node:perf_hooks");

// src/bundle.js
var import_node_fs = require("node:fs");
var import_promises = require("node:fs/promises");
var import_node_os = require("node:os");
var import_node_path = require("node:path");
var import_promises2 = require("node:stream/promises");
var import_node_zlib = require("node:zlib");
var import_yauzl = __toESM(require_yauzl(), 1);

// node_modules/zod/v3/helpers/util.js
var util;
(function(util2) {
  util2.assertEqual = (_) => {
  };
  function assertIs(_arg) {
  }
  util2.assertIs = assertIs;
  function assertNever(_x) {
    throw new Error();
  }
  util2.assertNever = assertNever;
  util2.arrayToEnum = (items) => {
    const obj = {};
    for (const item of items) {
      obj[item] = item;
    }
    return obj;
  };
  util2.getValidEnumValues = (obj) => {
    const validKeys = util2.objectKeys(obj).filter((k) => typeof obj[obj[k]] !== "number");
    const filtered = {};
    for (const k of validKeys) {
      filtered[k] = obj[k];
    }
    return util2.objectValues(filtered);
  };
  util2.objectValues = (obj) => {
    return util2.objectKeys(obj).map(function(e) {
      return obj[e];
    });
  };
  util2.objectKeys = typeof Object.keys === "function" ? (obj) => Object.keys(obj) : (object) => {
    const keys2 = [];
    for (const key in object) {
      if (Object.prototype.hasOwnProperty.call(object, key)) {
        keys2.push(key);
      }
    }
    return keys2;
  };
  util2.find = (arr, checker) => {
    for (const item of arr) {
      if (checker(item))
        return item;
    }
    return void 0;
  };
  util2.isInteger = typeof Number.isInteger === "function" ? (val) => Number.isInteger(val) : (val) => typeof val === "number" && Number.isFinite(val) && Math.floor(val) === val;
  function joinValues(array, separator = " | ") {
    return array.map((val) => typeof val === "string" ? `'${val}'` : val).join(separator);
  }
  util2.joinValues = joinValues;
  util2.jsonStringifyReplacer = (_, value) => {
    if (typeof value === "bigint") {
      return value.toString();
    }
    return value;
  };
})(util || (util = {}));
var objectUtil;
(function(objectUtil2) {
  objectUtil2.mergeShapes = (first, second) => {
    return {
      ...first,
      ...second
      // second overwrites first
    };
  };
})(objectUtil || (objectUtil = {}));
var ZodParsedType = util.arrayToEnum([
  "string",
  "nan",
  "number",
  "integer",
  "float",
  "boolean",
  "date",
  "bigint",
  "symbol",
  "function",
  "undefined",
  "null",
  "array",
  "object",
  "unknown",
  "promise",
  "void",
  "never",
  "map",
  "set"
]);
var getParsedType = (data) => {
  const t = typeof data;
  switch (t) {
    case "undefined":
      return ZodParsedType.undefined;
    case "string":
      return ZodParsedType.string;
    case "number":
      return Number.isNaN(data) ? ZodParsedType.nan : ZodParsedType.number;
    case "boolean":
      return ZodParsedType.boolean;
    case "function":
      return ZodParsedType.function;
    case "bigint":
      return ZodParsedType.bigint;
    case "symbol":
      return ZodParsedType.symbol;
    case "object":
      if (Array.isArray(data)) {
        return ZodParsedType.array;
      }
      if (data === null) {
        return ZodParsedType.null;
      }
      if (data.then && typeof data.then === "function" && data.catch && typeof data.catch === "function") {
        return ZodParsedType.promise;
      }
      if (typeof Map !== "undefined" && data instanceof Map) {
        return ZodParsedType.map;
      }
      if (typeof Set !== "undefined" && data instanceof Set) {
        return ZodParsedType.set;
      }
      if (typeof Date !== "undefined" && data instanceof Date) {
        return ZodParsedType.date;
      }
      return ZodParsedType.object;
    default:
      return ZodParsedType.unknown;
  }
};

// node_modules/zod/v3/ZodError.js
var ZodIssueCode = util.arrayToEnum([
  "invalid_type",
  "invalid_literal",
  "custom",
  "invalid_union",
  "invalid_union_discriminator",
  "invalid_enum_value",
  "unrecognized_keys",
  "invalid_arguments",
  "invalid_return_type",
  "invalid_date",
  "invalid_string",
  "too_small",
  "too_big",
  "invalid_intersection_types",
  "not_multiple_of",
  "not_finite"
]);
var ZodError = class _ZodError extends Error {
  get errors() {
    return this.issues;
  }
  constructor(issues) {
    super();
    this.issues = [];
    this.addIssue = (sub) => {
      this.issues = [...this.issues, sub];
    };
    this.addIssues = (subs = []) => {
      this.issues = [...this.issues, ...subs];
    };
    const actualProto = new.target.prototype;
    if (Object.setPrototypeOf) {
      Object.setPrototypeOf(this, actualProto);
    } else {
      this.__proto__ = actualProto;
    }
    this.name = "ZodError";
    this.issues = issues;
  }
  format(_mapper) {
    const mapper = _mapper || function(issue) {
      return issue.message;
    };
    const fieldErrors = { _errors: [] };
    const processError = (error) => {
      for (const issue of error.issues) {
        if (issue.code === "invalid_union") {
          issue.unionErrors.map(processError);
        } else if (issue.code === "invalid_return_type") {
          processError(issue.returnTypeError);
        } else if (issue.code === "invalid_arguments") {
          processError(issue.argumentsError);
        } else if (issue.path.length === 0) {
          fieldErrors._errors.push(mapper(issue));
        } else {
          let curr = fieldErrors;
          let i = 0;
          while (i < issue.path.length) {
            const el = issue.path[i];
            const terminal2 = i === issue.path.length - 1;
            if (!terminal2) {
              curr[el] = curr[el] || { _errors: [] };
            } else {
              curr[el] = curr[el] || { _errors: [] };
              curr[el]._errors.push(mapper(issue));
            }
            curr = curr[el];
            i++;
          }
        }
      }
    };
    processError(this);
    return fieldErrors;
  }
  static assert(value) {
    if (!(value instanceof _ZodError)) {
      throw new Error(`Not a ZodError: ${value}`);
    }
  }
  toString() {
    return this.message;
  }
  get message() {
    return JSON.stringify(this.issues, util.jsonStringifyReplacer, 2);
  }
  get isEmpty() {
    return this.issues.length === 0;
  }
  flatten(mapper = (issue) => issue.message) {
    const fieldErrors = {};
    const formErrors = [];
    for (const sub of this.issues) {
      if (sub.path.length > 0) {
        const firstEl = sub.path[0];
        fieldErrors[firstEl] = fieldErrors[firstEl] || [];
        fieldErrors[firstEl].push(mapper(sub));
      } else {
        formErrors.push(mapper(sub));
      }
    }
    return { formErrors, fieldErrors };
  }
  get formErrors() {
    return this.flatten();
  }
};
ZodError.create = (issues) => {
  const error = new ZodError(issues);
  return error;
};

// node_modules/zod/v3/locales/en.js
var errorMap = (issue, _ctx) => {
  let message2;
  switch (issue.code) {
    case ZodIssueCode.invalid_type:
      if (issue.received === ZodParsedType.undefined) {
        message2 = "Required";
      } else {
        message2 = `Expected ${issue.expected}, received ${issue.received}`;
      }
      break;
    case ZodIssueCode.invalid_literal:
      message2 = `Invalid literal value, expected ${JSON.stringify(issue.expected, util.jsonStringifyReplacer)}`;
      break;
    case ZodIssueCode.unrecognized_keys:
      message2 = `Unrecognized key(s) in object: ${util.joinValues(issue.keys, ", ")}`;
      break;
    case ZodIssueCode.invalid_union:
      message2 = `Invalid input`;
      break;
    case ZodIssueCode.invalid_union_discriminator:
      message2 = `Invalid discriminator value. Expected ${util.joinValues(issue.options)}`;
      break;
    case ZodIssueCode.invalid_enum_value:
      message2 = `Invalid enum value. Expected ${util.joinValues(issue.options)}, received '${issue.received}'`;
      break;
    case ZodIssueCode.invalid_arguments:
      message2 = `Invalid function arguments`;
      break;
    case ZodIssueCode.invalid_return_type:
      message2 = `Invalid function return type`;
      break;
    case ZodIssueCode.invalid_date:
      message2 = `Invalid date`;
      break;
    case ZodIssueCode.invalid_string:
      if (typeof issue.validation === "object") {
        if ("includes" in issue.validation) {
          message2 = `Invalid input: must include "${issue.validation.includes}"`;
          if (typeof issue.validation.position === "number") {
            message2 = `${message2} at one or more positions greater than or equal to ${issue.validation.position}`;
          }
        } else if ("startsWith" in issue.validation) {
          message2 = `Invalid input: must start with "${issue.validation.startsWith}"`;
        } else if ("endsWith" in issue.validation) {
          message2 = `Invalid input: must end with "${issue.validation.endsWith}"`;
        } else {
          util.assertNever(issue.validation);
        }
      } else if (issue.validation !== "regex") {
        message2 = `Invalid ${issue.validation}`;
      } else {
        message2 = "Invalid";
      }
      break;
    case ZodIssueCode.too_small:
      if (issue.type === "array")
        message2 = `Array must contain ${issue.exact ? "exactly" : issue.inclusive ? `at least` : `more than`} ${issue.minimum} element(s)`;
      else if (issue.type === "string")
        message2 = `String must contain ${issue.exact ? "exactly" : issue.inclusive ? `at least` : `over`} ${issue.minimum} character(s)`;
      else if (issue.type === "number")
        message2 = `Number must be ${issue.exact ? `exactly equal to ` : issue.inclusive ? `greater than or equal to ` : `greater than `}${issue.minimum}`;
      else if (issue.type === "bigint")
        message2 = `Number must be ${issue.exact ? `exactly equal to ` : issue.inclusive ? `greater than or equal to ` : `greater than `}${issue.minimum}`;
      else if (issue.type === "date")
        message2 = `Date must be ${issue.exact ? `exactly equal to ` : issue.inclusive ? `greater than or equal to ` : `greater than `}${new Date(Number(issue.minimum))}`;
      else
        message2 = "Invalid input";
      break;
    case ZodIssueCode.too_big:
      if (issue.type === "array")
        message2 = `Array must contain ${issue.exact ? `exactly` : issue.inclusive ? `at most` : `less than`} ${issue.maximum} element(s)`;
      else if (issue.type === "string")
        message2 = `String must contain ${issue.exact ? `exactly` : issue.inclusive ? `at most` : `under`} ${issue.maximum} character(s)`;
      else if (issue.type === "number")
        message2 = `Number must be ${issue.exact ? `exactly` : issue.inclusive ? `less than or equal to` : `less than`} ${issue.maximum}`;
      else if (issue.type === "bigint")
        message2 = `BigInt must be ${issue.exact ? `exactly` : issue.inclusive ? `less than or equal to` : `less than`} ${issue.maximum}`;
      else if (issue.type === "date")
        message2 = `Date must be ${issue.exact ? `exactly` : issue.inclusive ? `smaller than or equal to` : `smaller than`} ${new Date(Number(issue.maximum))}`;
      else
        message2 = "Invalid input";
      break;
    case ZodIssueCode.custom:
      message2 = `Invalid input`;
      break;
    case ZodIssueCode.invalid_intersection_types:
      message2 = `Intersection results could not be merged`;
      break;
    case ZodIssueCode.not_multiple_of:
      message2 = `Number must be a multiple of ${issue.multipleOf}`;
      break;
    case ZodIssueCode.not_finite:
      message2 = "Number must be finite";
      break;
    default:
      message2 = _ctx.defaultError;
      util.assertNever(issue);
  }
  return { message: message2 };
};
var en_default = errorMap;

// node_modules/zod/v3/errors.js
var overrideErrorMap = en_default;
function getErrorMap() {
  return overrideErrorMap;
}

// node_modules/zod/v3/helpers/parseUtil.js
var makeIssue = (params) => {
  const { data, path, errorMaps, issueData } = params;
  const fullPath = [...path, ...issueData.path || []];
  const fullIssue = {
    ...issueData,
    path: fullPath
  };
  if (issueData.message !== void 0) {
    return {
      ...issueData,
      path: fullPath,
      message: issueData.message
    };
  }
  let errorMessage = "";
  const maps = errorMaps.filter((m) => !!m).slice().reverse();
  for (const map of maps) {
    errorMessage = map(fullIssue, { data, defaultError: errorMessage }).message;
  }
  return {
    ...issueData,
    path: fullPath,
    message: errorMessage
  };
};
function addIssueToContext(ctx, issueData) {
  const overrideMap = getErrorMap();
  const issue = makeIssue({
    issueData,
    data: ctx.data,
    path: ctx.path,
    errorMaps: [
      ctx.common.contextualErrorMap,
      // contextual error map is first priority
      ctx.schemaErrorMap,
      // then schema-bound map if available
      overrideMap,
      // then global override map
      overrideMap === en_default ? void 0 : en_default
      // then global default map
    ].filter((x) => !!x)
  });
  ctx.common.issues.push(issue);
}
var ParseStatus = class _ParseStatus {
  constructor() {
    this.value = "valid";
  }
  dirty() {
    if (this.value === "valid")
      this.value = "dirty";
  }
  abort() {
    if (this.value !== "aborted")
      this.value = "aborted";
  }
  static mergeArray(status, results) {
    const arrayValue = [];
    for (const s of results) {
      if (s.status === "aborted")
        return INVALID;
      if (s.status === "dirty")
        status.dirty();
      arrayValue.push(s.value);
    }
    return { status: status.value, value: arrayValue };
  }
  static async mergeObjectAsync(status, pairs) {
    const syncPairs = [];
    for (const pair of pairs) {
      const key = await pair.key;
      const value = await pair.value;
      syncPairs.push({
        key,
        value
      });
    }
    return _ParseStatus.mergeObjectSync(status, syncPairs);
  }
  static mergeObjectSync(status, pairs) {
    const finalObject = {};
    for (const pair of pairs) {
      const { key, value } = pair;
      if (key.status === "aborted")
        return INVALID;
      if (value.status === "aborted")
        return INVALID;
      if (key.status === "dirty")
        status.dirty();
      if (value.status === "dirty")
        status.dirty();
      if (key.value !== "__proto__" && (typeof value.value !== "undefined" || pair.alwaysSet)) {
        finalObject[key.value] = value.value;
      }
    }
    return { status: status.value, value: finalObject };
  }
};
var INVALID = Object.freeze({
  status: "aborted"
});
var DIRTY = (value) => ({ status: "dirty", value });
var OK = (value) => ({ status: "valid", value });
var isAborted = (x) => x.status === "aborted";
var isDirty = (x) => x.status === "dirty";
var isValid = (x) => x.status === "valid";
var isAsync = (x) => typeof Promise !== "undefined" && x instanceof Promise;

// node_modules/zod/v3/helpers/errorUtil.js
var errorUtil;
(function(errorUtil2) {
  errorUtil2.errToObj = (message2) => typeof message2 === "string" ? { message: message2 } : message2 || {};
  errorUtil2.toString = (message2) => typeof message2 === "string" ? message2 : message2?.message;
})(errorUtil || (errorUtil = {}));

// node_modules/zod/v3/types.js
var ParseInputLazyPath = class {
  constructor(parent, value, path, key) {
    this._cachedPath = [];
    this.parent = parent;
    this.data = value;
    this._path = path;
    this._key = key;
  }
  get path() {
    if (!this._cachedPath.length) {
      if (Array.isArray(this._key)) {
        this._cachedPath.push(...this._path, ...this._key);
      } else {
        this._cachedPath.push(...this._path, this._key);
      }
    }
    return this._cachedPath;
  }
};
var handleResult = (ctx, result2) => {
  if (isValid(result2)) {
    return { success: true, data: result2.value };
  } else {
    if (!ctx.common.issues.length) {
      throw new Error("Validation failed but no issues detected.");
    }
    return {
      success: false,
      get error() {
        if (this._error)
          return this._error;
        const error = new ZodError(ctx.common.issues);
        this._error = error;
        return this._error;
      }
    };
  }
};
function processCreateParams(params) {
  if (!params)
    return {};
  const { errorMap: errorMap2, invalid_type_error, required_error, description } = params;
  if (errorMap2 && (invalid_type_error || required_error)) {
    throw new Error(`Can't use "invalid_type_error" or "required_error" in conjunction with custom error map.`);
  }
  if (errorMap2)
    return { errorMap: errorMap2, description };
  const customMap = (iss, ctx) => {
    const { message: message2 } = params;
    if (iss.code === "invalid_enum_value") {
      return { message: message2 ?? ctx.defaultError };
    }
    if (typeof ctx.data === "undefined") {
      return { message: message2 ?? required_error ?? ctx.defaultError };
    }
    if (iss.code !== "invalid_type")
      return { message: ctx.defaultError };
    return { message: message2 ?? invalid_type_error ?? ctx.defaultError };
  };
  return { errorMap: customMap, description };
}
var ZodType = class {
  get description() {
    return this._def.description;
  }
  _getType(input) {
    return getParsedType(input.data);
  }
  _getOrReturnCtx(input, ctx) {
    return ctx || {
      common: input.parent.common,
      data: input.data,
      parsedType: getParsedType(input.data),
      schemaErrorMap: this._def.errorMap,
      path: input.path,
      parent: input.parent
    };
  }
  _processInputParams(input) {
    return {
      status: new ParseStatus(),
      ctx: {
        common: input.parent.common,
        data: input.data,
        parsedType: getParsedType(input.data),
        schemaErrorMap: this._def.errorMap,
        path: input.path,
        parent: input.parent
      }
    };
  }
  _parseSync(input) {
    const result2 = this._parse(input);
    if (isAsync(result2)) {
      throw new Error("Synchronous parse encountered promise.");
    }
    return result2;
  }
  _parseAsync(input) {
    const result2 = this._parse(input);
    return Promise.resolve(result2);
  }
  parse(data, params) {
    const result2 = this.safeParse(data, params);
    if (result2.success)
      return result2.data;
    throw result2.error;
  }
  safeParse(data, params) {
    const ctx = {
      common: {
        issues: [],
        async: params?.async ?? false,
        contextualErrorMap: params?.errorMap
      },
      path: params?.path || [],
      schemaErrorMap: this._def.errorMap,
      parent: null,
      data,
      parsedType: getParsedType(data)
    };
    const result2 = this._parseSync({ data, path: ctx.path, parent: ctx });
    return handleResult(ctx, result2);
  }
  "~validate"(data) {
    const ctx = {
      common: {
        issues: [],
        async: !!this["~standard"].async
      },
      path: [],
      schemaErrorMap: this._def.errorMap,
      parent: null,
      data,
      parsedType: getParsedType(data)
    };
    if (!this["~standard"].async) {
      try {
        const result2 = this._parseSync({ data, path: [], parent: ctx });
        return isValid(result2) ? {
          value: result2.value
        } : {
          issues: ctx.common.issues
        };
      } catch (err) {
        if (err?.message?.toLowerCase()?.includes("encountered")) {
          this["~standard"].async = true;
        }
        ctx.common = {
          issues: [],
          async: true
        };
      }
    }
    return this._parseAsync({ data, path: [], parent: ctx }).then((result2) => isValid(result2) ? {
      value: result2.value
    } : {
      issues: ctx.common.issues
    });
  }
  async parseAsync(data, params) {
    const result2 = await this.safeParseAsync(data, params);
    if (result2.success)
      return result2.data;
    throw result2.error;
  }
  async safeParseAsync(data, params) {
    const ctx = {
      common: {
        issues: [],
        contextualErrorMap: params?.errorMap,
        async: true
      },
      path: params?.path || [],
      schemaErrorMap: this._def.errorMap,
      parent: null,
      data,
      parsedType: getParsedType(data)
    };
    const maybeAsyncResult = this._parse({ data, path: ctx.path, parent: ctx });
    const result2 = await (isAsync(maybeAsyncResult) ? maybeAsyncResult : Promise.resolve(maybeAsyncResult));
    return handleResult(ctx, result2);
  }
  refine(check2, message2) {
    const getIssueProperties = (val) => {
      if (typeof message2 === "string" || typeof message2 === "undefined") {
        return { message: message2 };
      } else if (typeof message2 === "function") {
        return message2(val);
      } else {
        return message2;
      }
    };
    return this._refinement((val, ctx) => {
      const result2 = check2(val);
      const setError = () => ctx.addIssue({
        code: ZodIssueCode.custom,
        ...getIssueProperties(val)
      });
      if (typeof Promise !== "undefined" && result2 instanceof Promise) {
        return result2.then((data) => {
          if (!data) {
            setError();
            return false;
          } else {
            return true;
          }
        });
      }
      if (!result2) {
        setError();
        return false;
      } else {
        return true;
      }
    });
  }
  refinement(check2, refinementData) {
    return this._refinement((val, ctx) => {
      if (!check2(val)) {
        ctx.addIssue(typeof refinementData === "function" ? refinementData(val, ctx) : refinementData);
        return false;
      } else {
        return true;
      }
    });
  }
  _refinement(refinement) {
    return new ZodEffects({
      schema: this,
      typeName: ZodFirstPartyTypeKind.ZodEffects,
      effect: { type: "refinement", refinement }
    });
  }
  superRefine(refinement) {
    return this._refinement(refinement);
  }
  constructor(def) {
    this.spa = this.safeParseAsync;
    this._def = def;
    this.parse = this.parse.bind(this);
    this.safeParse = this.safeParse.bind(this);
    this.parseAsync = this.parseAsync.bind(this);
    this.safeParseAsync = this.safeParseAsync.bind(this);
    this.spa = this.spa.bind(this);
    this.refine = this.refine.bind(this);
    this.refinement = this.refinement.bind(this);
    this.superRefine = this.superRefine.bind(this);
    this.optional = this.optional.bind(this);
    this.nullable = this.nullable.bind(this);
    this.nullish = this.nullish.bind(this);
    this.array = this.array.bind(this);
    this.promise = this.promise.bind(this);
    this.or = this.or.bind(this);
    this.and = this.and.bind(this);
    this.transform = this.transform.bind(this);
    this.brand = this.brand.bind(this);
    this.default = this.default.bind(this);
    this.catch = this.catch.bind(this);
    this.describe = this.describe.bind(this);
    this.pipe = this.pipe.bind(this);
    this.readonly = this.readonly.bind(this);
    this.isNullable = this.isNullable.bind(this);
    this.isOptional = this.isOptional.bind(this);
    this["~standard"] = {
      version: 1,
      vendor: "zod",
      validate: (data) => this["~validate"](data)
    };
  }
  optional() {
    return ZodOptional.create(this, this._def);
  }
  nullable() {
    return ZodNullable.create(this, this._def);
  }
  nullish() {
    return this.nullable().optional();
  }
  array() {
    return ZodArray.create(this);
  }
  promise() {
    return ZodPromise.create(this, this._def);
  }
  or(option) {
    return ZodUnion.create([this, option], this._def);
  }
  and(incoming) {
    return ZodIntersection.create(this, incoming, this._def);
  }
  transform(transform) {
    return new ZodEffects({
      ...processCreateParams(this._def),
      schema: this,
      typeName: ZodFirstPartyTypeKind.ZodEffects,
      effect: { type: "transform", transform }
    });
  }
  default(def) {
    const defaultValueFunc = typeof def === "function" ? def : () => def;
    return new ZodDefault({
      ...processCreateParams(this._def),
      innerType: this,
      defaultValue: defaultValueFunc,
      typeName: ZodFirstPartyTypeKind.ZodDefault
    });
  }
  brand() {
    return new ZodBranded({
      typeName: ZodFirstPartyTypeKind.ZodBranded,
      type: this,
      ...processCreateParams(this._def)
    });
  }
  catch(def) {
    const catchValueFunc = typeof def === "function" ? def : () => def;
    return new ZodCatch({
      ...processCreateParams(this._def),
      innerType: this,
      catchValue: catchValueFunc,
      typeName: ZodFirstPartyTypeKind.ZodCatch
    });
  }
  describe(description) {
    const This = this.constructor;
    return new This({
      ...this._def,
      description
    });
  }
  pipe(target) {
    return ZodPipeline.create(this, target);
  }
  readonly() {
    return ZodReadonly.create(this);
  }
  isOptional() {
    return this.safeParse(void 0).success;
  }
  isNullable() {
    return this.safeParse(null).success;
  }
};
var cuidRegex = /^c[^\s-]{8,}$/i;
var cuid2Regex = /^[0-9a-z]+$/;
var ulidRegex = /^[0-9A-HJKMNP-TV-Z]{26}$/i;
var uuidRegex = /^[0-9a-fA-F]{8}\b-[0-9a-fA-F]{4}\b-[0-9a-fA-F]{4}\b-[0-9a-fA-F]{4}\b-[0-9a-fA-F]{12}$/i;
var nanoidRegex = /^[a-z0-9_-]{21}$/i;
var jwtRegex = /^[A-Za-z0-9-_]+\.[A-Za-z0-9-_]+\.[A-Za-z0-9-_]*$/;
var durationRegex = /^[-+]?P(?!$)(?:(?:[-+]?\d+Y)|(?:[-+]?\d+[.,]\d+Y$))?(?:(?:[-+]?\d+M)|(?:[-+]?\d+[.,]\d+M$))?(?:(?:[-+]?\d+W)|(?:[-+]?\d+[.,]\d+W$))?(?:(?:[-+]?\d+D)|(?:[-+]?\d+[.,]\d+D$))?(?:T(?=[\d+-])(?:(?:[-+]?\d+H)|(?:[-+]?\d+[.,]\d+H$))?(?:(?:[-+]?\d+M)|(?:[-+]?\d+[.,]\d+M$))?(?:[-+]?\d+(?:[.,]\d+)?S)?)??$/;
var emailRegex = /^(?!\.)(?!.*\.\.)([A-Z0-9_'+\-\.]*)[A-Z0-9_+-]@([A-Z0-9][A-Z0-9\-]*\.)+[A-Z]{2,}$/i;
var _emojiRegex = `^(\\p{Extended_Pictographic}|\\p{Emoji_Component})+$`;
var emojiRegex;
var ipv4Regex = /^(?:(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])$/;
var ipv4CidrRegex = /^(?:(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\/(3[0-2]|[12]?[0-9])$/;
var ipv6Regex = /^(([0-9a-fA-F]{1,4}:){7,7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:)|fe80:(:[0-9a-fA-F]{0,4}){0,4}%[0-9a-zA-Z]{1,}|::(ffff(:0{1,4}){0,1}:){0,1}((25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])\.){3,3}(25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])|([0-9a-fA-F]{1,4}:){1,4}:((25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])\.){3,3}(25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9]))$/;
var ipv6CidrRegex = /^(([0-9a-fA-F]{1,4}:){7,7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:)|fe80:(:[0-9a-fA-F]{0,4}){0,4}%[0-9a-zA-Z]{1,}|::(ffff(:0{1,4}){0,1}:){0,1}((25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])\.){3,3}(25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])|([0-9a-fA-F]{1,4}:){1,4}:((25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])\.){3,3}(25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9]))\/(12[0-8]|1[01][0-9]|[1-9]?[0-9])$/;
var base64Regex = /^([0-9a-zA-Z+/]{4})*(([0-9a-zA-Z+/]{2}==)|([0-9a-zA-Z+/]{3}=))?$/;
var base64urlRegex = /^([0-9a-zA-Z-_]{4})*(([0-9a-zA-Z-_]{2}(==)?)|([0-9a-zA-Z-_]{3}(=)?))?$/;
var dateRegexSource = `((\\d\\d[2468][048]|\\d\\d[13579][26]|\\d\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\d{4}-((0[13578]|1[02])-(0[1-9]|[12]\\d|3[01])|(0[469]|11)-(0[1-9]|[12]\\d|30)|(02)-(0[1-9]|1\\d|2[0-8])))`;
var dateRegex = new RegExp(`^${dateRegexSource}$`);
function timeRegexSource(args) {
  let secondsRegexSource = `[0-5]\\d`;
  if (args.precision) {
    secondsRegexSource = `${secondsRegexSource}\\.\\d{${args.precision}}`;
  } else if (args.precision == null) {
    secondsRegexSource = `${secondsRegexSource}(\\.\\d+)?`;
  }
  const secondsQuantifier = args.precision ? "+" : "?";
  return `([01]\\d|2[0-3]):[0-5]\\d(:${secondsRegexSource})${secondsQuantifier}`;
}
function timeRegex(args) {
  return new RegExp(`^${timeRegexSource(args)}$`);
}
function datetimeRegex(args) {
  let regex = `${dateRegexSource}T${timeRegexSource(args)}`;
  const opts = [];
  opts.push(args.local ? `Z?` : `Z`);
  if (args.offset)
    opts.push(`([+-]\\d{2}:?\\d{2})`);
  regex = `${regex}(${opts.join("|")})`;
  return new RegExp(`^${regex}$`);
}
function isValidIP(ip, version) {
  if ((version === "v4" || !version) && ipv4Regex.test(ip)) {
    return true;
  }
  if ((version === "v6" || !version) && ipv6Regex.test(ip)) {
    return true;
  }
  return false;
}
function isValidJWT(jwt, alg) {
  if (!jwtRegex.test(jwt))
    return false;
  try {
    const [header] = jwt.split(".");
    if (!header)
      return false;
    const base64 = header.replace(/-/g, "+").replace(/_/g, "/").padEnd(header.length + (4 - header.length % 4) % 4, "=");
    const decoded = JSON.parse(atob(base64));
    if (typeof decoded !== "object" || decoded === null)
      return false;
    if ("typ" in decoded && decoded?.typ !== "JWT")
      return false;
    if (!decoded.alg)
      return false;
    if (alg && decoded.alg !== alg)
      return false;
    return true;
  } catch {
    return false;
  }
}
function isValidCidr(ip, version) {
  if ((version === "v4" || !version) && ipv4CidrRegex.test(ip)) {
    return true;
  }
  if ((version === "v6" || !version) && ipv6CidrRegex.test(ip)) {
    return true;
  }
  return false;
}
var ZodString = class _ZodString extends ZodType {
  _parse(input) {
    if (this._def.coerce) {
      input.data = String(input.data);
    }
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.string) {
      const ctx2 = this._getOrReturnCtx(input);
      addIssueToContext(ctx2, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.string,
        received: ctx2.parsedType
      });
      return INVALID;
    }
    const status = new ParseStatus();
    let ctx = void 0;
    for (const check2 of this._def.checks) {
      if (check2.kind === "min") {
        if (input.data.length < check2.value) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.too_small,
            minimum: check2.value,
            type: "string",
            inclusive: true,
            exact: false,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "max") {
        if (input.data.length > check2.value) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.too_big,
            maximum: check2.value,
            type: "string",
            inclusive: true,
            exact: false,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "length") {
        const tooBig = input.data.length > check2.value;
        const tooSmall = input.data.length < check2.value;
        if (tooBig || tooSmall) {
          ctx = this._getOrReturnCtx(input, ctx);
          if (tooBig) {
            addIssueToContext(ctx, {
              code: ZodIssueCode.too_big,
              maximum: check2.value,
              type: "string",
              inclusive: true,
              exact: true,
              message: check2.message
            });
          } else if (tooSmall) {
            addIssueToContext(ctx, {
              code: ZodIssueCode.too_small,
              minimum: check2.value,
              type: "string",
              inclusive: true,
              exact: true,
              message: check2.message
            });
          }
          status.dirty();
        }
      } else if (check2.kind === "email") {
        if (!emailRegex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "email",
            code: ZodIssueCode.invalid_string,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "emoji") {
        if (!emojiRegex) {
          emojiRegex = new RegExp(_emojiRegex, "u");
        }
        if (!emojiRegex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "emoji",
            code: ZodIssueCode.invalid_string,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "uuid") {
        if (!uuidRegex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "uuid",
            code: ZodIssueCode.invalid_string,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "nanoid") {
        if (!nanoidRegex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "nanoid",
            code: ZodIssueCode.invalid_string,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "cuid") {
        if (!cuidRegex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "cuid",
            code: ZodIssueCode.invalid_string,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "cuid2") {
        if (!cuid2Regex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "cuid2",
            code: ZodIssueCode.invalid_string,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "ulid") {
        if (!ulidRegex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "ulid",
            code: ZodIssueCode.invalid_string,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "url") {
        try {
          new URL(input.data);
        } catch {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "url",
            code: ZodIssueCode.invalid_string,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "regex") {
        check2.regex.lastIndex = 0;
        const testResult = check2.regex.test(input.data);
        if (!testResult) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "regex",
            code: ZodIssueCode.invalid_string,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "trim") {
        input.data = input.data.trim();
      } else if (check2.kind === "includes") {
        if (!input.data.includes(check2.value, check2.position)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.invalid_string,
            validation: { includes: check2.value, position: check2.position },
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "toLowerCase") {
        input.data = input.data.toLowerCase();
      } else if (check2.kind === "toUpperCase") {
        input.data = input.data.toUpperCase();
      } else if (check2.kind === "startsWith") {
        if (!input.data.startsWith(check2.value)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.invalid_string,
            validation: { startsWith: check2.value },
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "endsWith") {
        if (!input.data.endsWith(check2.value)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.invalid_string,
            validation: { endsWith: check2.value },
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "datetime") {
        const regex = datetimeRegex(check2);
        if (!regex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.invalid_string,
            validation: "datetime",
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "date") {
        const regex = dateRegex;
        if (!regex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.invalid_string,
            validation: "date",
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "time") {
        const regex = timeRegex(check2);
        if (!regex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.invalid_string,
            validation: "time",
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "duration") {
        if (!durationRegex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "duration",
            code: ZodIssueCode.invalid_string,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "ip") {
        if (!isValidIP(input.data, check2.version)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "ip",
            code: ZodIssueCode.invalid_string,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "jwt") {
        if (!isValidJWT(input.data, check2.alg)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "jwt",
            code: ZodIssueCode.invalid_string,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "cidr") {
        if (!isValidCidr(input.data, check2.version)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "cidr",
            code: ZodIssueCode.invalid_string,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "base64") {
        if (!base64Regex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "base64",
            code: ZodIssueCode.invalid_string,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "base64url") {
        if (!base64urlRegex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "base64url",
            code: ZodIssueCode.invalid_string,
            message: check2.message
          });
          status.dirty();
        }
      } else {
        util.assertNever(check2);
      }
    }
    return { status: status.value, value: input.data };
  }
  _regex(regex, validation, message2) {
    return this.refinement((data) => regex.test(data), {
      validation,
      code: ZodIssueCode.invalid_string,
      ...errorUtil.errToObj(message2)
    });
  }
  _addCheck(check2) {
    return new _ZodString({
      ...this._def,
      checks: [...this._def.checks, check2]
    });
  }
  email(message2) {
    return this._addCheck({ kind: "email", ...errorUtil.errToObj(message2) });
  }
  url(message2) {
    return this._addCheck({ kind: "url", ...errorUtil.errToObj(message2) });
  }
  emoji(message2) {
    return this._addCheck({ kind: "emoji", ...errorUtil.errToObj(message2) });
  }
  uuid(message2) {
    return this._addCheck({ kind: "uuid", ...errorUtil.errToObj(message2) });
  }
  nanoid(message2) {
    return this._addCheck({ kind: "nanoid", ...errorUtil.errToObj(message2) });
  }
  cuid(message2) {
    return this._addCheck({ kind: "cuid", ...errorUtil.errToObj(message2) });
  }
  cuid2(message2) {
    return this._addCheck({ kind: "cuid2", ...errorUtil.errToObj(message2) });
  }
  ulid(message2) {
    return this._addCheck({ kind: "ulid", ...errorUtil.errToObj(message2) });
  }
  base64(message2) {
    return this._addCheck({ kind: "base64", ...errorUtil.errToObj(message2) });
  }
  base64url(message2) {
    return this._addCheck({
      kind: "base64url",
      ...errorUtil.errToObj(message2)
    });
  }
  jwt(options2) {
    return this._addCheck({ kind: "jwt", ...errorUtil.errToObj(options2) });
  }
  ip(options2) {
    return this._addCheck({ kind: "ip", ...errorUtil.errToObj(options2) });
  }
  cidr(options2) {
    return this._addCheck({ kind: "cidr", ...errorUtil.errToObj(options2) });
  }
  datetime(options2) {
    if (typeof options2 === "string") {
      return this._addCheck({
        kind: "datetime",
        precision: null,
        offset: false,
        local: false,
        message: options2
      });
    }
    return this._addCheck({
      kind: "datetime",
      precision: typeof options2?.precision === "undefined" ? null : options2?.precision,
      offset: options2?.offset ?? false,
      local: options2?.local ?? false,
      ...errorUtil.errToObj(options2?.message)
    });
  }
  date(message2) {
    return this._addCheck({ kind: "date", message: message2 });
  }
  time(options2) {
    if (typeof options2 === "string") {
      return this._addCheck({
        kind: "time",
        precision: null,
        message: options2
      });
    }
    return this._addCheck({
      kind: "time",
      precision: typeof options2?.precision === "undefined" ? null : options2?.precision,
      ...errorUtil.errToObj(options2?.message)
    });
  }
  duration(message2) {
    return this._addCheck({ kind: "duration", ...errorUtil.errToObj(message2) });
  }
  regex(regex, message2) {
    return this._addCheck({
      kind: "regex",
      regex,
      ...errorUtil.errToObj(message2)
    });
  }
  includes(value, options2) {
    return this._addCheck({
      kind: "includes",
      value,
      position: options2?.position,
      ...errorUtil.errToObj(options2?.message)
    });
  }
  startsWith(value, message2) {
    return this._addCheck({
      kind: "startsWith",
      value,
      ...errorUtil.errToObj(message2)
    });
  }
  endsWith(value, message2) {
    return this._addCheck({
      kind: "endsWith",
      value,
      ...errorUtil.errToObj(message2)
    });
  }
  min(minLength, message2) {
    return this._addCheck({
      kind: "min",
      value: minLength,
      ...errorUtil.errToObj(message2)
    });
  }
  max(maxLength, message2) {
    return this._addCheck({
      kind: "max",
      value: maxLength,
      ...errorUtil.errToObj(message2)
    });
  }
  length(len, message2) {
    return this._addCheck({
      kind: "length",
      value: len,
      ...errorUtil.errToObj(message2)
    });
  }
  /**
   * Equivalent to `.min(1)`
   */
  nonempty(message2) {
    return this.min(1, errorUtil.errToObj(message2));
  }
  trim() {
    return new _ZodString({
      ...this._def,
      checks: [...this._def.checks, { kind: "trim" }]
    });
  }
  toLowerCase() {
    return new _ZodString({
      ...this._def,
      checks: [...this._def.checks, { kind: "toLowerCase" }]
    });
  }
  toUpperCase() {
    return new _ZodString({
      ...this._def,
      checks: [...this._def.checks, { kind: "toUpperCase" }]
    });
  }
  get isDatetime() {
    return !!this._def.checks.find((ch) => ch.kind === "datetime");
  }
  get isDate() {
    return !!this._def.checks.find((ch) => ch.kind === "date");
  }
  get isTime() {
    return !!this._def.checks.find((ch) => ch.kind === "time");
  }
  get isDuration() {
    return !!this._def.checks.find((ch) => ch.kind === "duration");
  }
  get isEmail() {
    return !!this._def.checks.find((ch) => ch.kind === "email");
  }
  get isURL() {
    return !!this._def.checks.find((ch) => ch.kind === "url");
  }
  get isEmoji() {
    return !!this._def.checks.find((ch) => ch.kind === "emoji");
  }
  get isUUID() {
    return !!this._def.checks.find((ch) => ch.kind === "uuid");
  }
  get isNANOID() {
    return !!this._def.checks.find((ch) => ch.kind === "nanoid");
  }
  get isCUID() {
    return !!this._def.checks.find((ch) => ch.kind === "cuid");
  }
  get isCUID2() {
    return !!this._def.checks.find((ch) => ch.kind === "cuid2");
  }
  get isULID() {
    return !!this._def.checks.find((ch) => ch.kind === "ulid");
  }
  get isIP() {
    return !!this._def.checks.find((ch) => ch.kind === "ip");
  }
  get isCIDR() {
    return !!this._def.checks.find((ch) => ch.kind === "cidr");
  }
  get isBase64() {
    return !!this._def.checks.find((ch) => ch.kind === "base64");
  }
  get isBase64url() {
    return !!this._def.checks.find((ch) => ch.kind === "base64url");
  }
  get minLength() {
    let min = null;
    for (const ch of this._def.checks) {
      if (ch.kind === "min") {
        if (min === null || ch.value > min)
          min = ch.value;
      }
    }
    return min;
  }
  get maxLength() {
    let max = null;
    for (const ch of this._def.checks) {
      if (ch.kind === "max") {
        if (max === null || ch.value < max)
          max = ch.value;
      }
    }
    return max;
  }
};
ZodString.create = (params) => {
  return new ZodString({
    checks: [],
    typeName: ZodFirstPartyTypeKind.ZodString,
    coerce: params?.coerce ?? false,
    ...processCreateParams(params)
  });
};
function floatSafeRemainder(val, step) {
  const valDecCount = (val.toString().split(".")[1] || "").length;
  const stepDecCount = (step.toString().split(".")[1] || "").length;
  const decCount = valDecCount > stepDecCount ? valDecCount : stepDecCount;
  const valInt = Number.parseInt(val.toFixed(decCount).replace(".", ""));
  const stepInt = Number.parseInt(step.toFixed(decCount).replace(".", ""));
  return valInt % stepInt / 10 ** decCount;
}
var ZodNumber = class _ZodNumber extends ZodType {
  constructor() {
    super(...arguments);
    this.min = this.gte;
    this.max = this.lte;
    this.step = this.multipleOf;
  }
  _parse(input) {
    if (this._def.coerce) {
      input.data = Number(input.data);
    }
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.number) {
      const ctx2 = this._getOrReturnCtx(input);
      addIssueToContext(ctx2, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.number,
        received: ctx2.parsedType
      });
      return INVALID;
    }
    let ctx = void 0;
    const status = new ParseStatus();
    for (const check2 of this._def.checks) {
      if (check2.kind === "int") {
        if (!util.isInteger(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.invalid_type,
            expected: "integer",
            received: "float",
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "min") {
        const tooSmall = check2.inclusive ? input.data < check2.value : input.data <= check2.value;
        if (tooSmall) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.too_small,
            minimum: check2.value,
            type: "number",
            inclusive: check2.inclusive,
            exact: false,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "max") {
        const tooBig = check2.inclusive ? input.data > check2.value : input.data >= check2.value;
        if (tooBig) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.too_big,
            maximum: check2.value,
            type: "number",
            inclusive: check2.inclusive,
            exact: false,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "multipleOf") {
        if (floatSafeRemainder(input.data, check2.value) !== 0) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.not_multiple_of,
            multipleOf: check2.value,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "finite") {
        if (!Number.isFinite(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.not_finite,
            message: check2.message
          });
          status.dirty();
        }
      } else {
        util.assertNever(check2);
      }
    }
    return { status: status.value, value: input.data };
  }
  gte(value, message2) {
    return this.setLimit("min", value, true, errorUtil.toString(message2));
  }
  gt(value, message2) {
    return this.setLimit("min", value, false, errorUtil.toString(message2));
  }
  lte(value, message2) {
    return this.setLimit("max", value, true, errorUtil.toString(message2));
  }
  lt(value, message2) {
    return this.setLimit("max", value, false, errorUtil.toString(message2));
  }
  setLimit(kind, value, inclusive, message2) {
    return new _ZodNumber({
      ...this._def,
      checks: [
        ...this._def.checks,
        {
          kind,
          value,
          inclusive,
          message: errorUtil.toString(message2)
        }
      ]
    });
  }
  _addCheck(check2) {
    return new _ZodNumber({
      ...this._def,
      checks: [...this._def.checks, check2]
    });
  }
  int(message2) {
    return this._addCheck({
      kind: "int",
      message: errorUtil.toString(message2)
    });
  }
  positive(message2) {
    return this._addCheck({
      kind: "min",
      value: 0,
      inclusive: false,
      message: errorUtil.toString(message2)
    });
  }
  negative(message2) {
    return this._addCheck({
      kind: "max",
      value: 0,
      inclusive: false,
      message: errorUtil.toString(message2)
    });
  }
  nonpositive(message2) {
    return this._addCheck({
      kind: "max",
      value: 0,
      inclusive: true,
      message: errorUtil.toString(message2)
    });
  }
  nonnegative(message2) {
    return this._addCheck({
      kind: "min",
      value: 0,
      inclusive: true,
      message: errorUtil.toString(message2)
    });
  }
  multipleOf(value, message2) {
    return this._addCheck({
      kind: "multipleOf",
      value,
      message: errorUtil.toString(message2)
    });
  }
  finite(message2) {
    return this._addCheck({
      kind: "finite",
      message: errorUtil.toString(message2)
    });
  }
  safe(message2) {
    return this._addCheck({
      kind: "min",
      inclusive: true,
      value: Number.MIN_SAFE_INTEGER,
      message: errorUtil.toString(message2)
    })._addCheck({
      kind: "max",
      inclusive: true,
      value: Number.MAX_SAFE_INTEGER,
      message: errorUtil.toString(message2)
    });
  }
  get minValue() {
    let min = null;
    for (const ch of this._def.checks) {
      if (ch.kind === "min") {
        if (min === null || ch.value > min)
          min = ch.value;
      }
    }
    return min;
  }
  get maxValue() {
    let max = null;
    for (const ch of this._def.checks) {
      if (ch.kind === "max") {
        if (max === null || ch.value < max)
          max = ch.value;
      }
    }
    return max;
  }
  get isInt() {
    return !!this._def.checks.find((ch) => ch.kind === "int" || ch.kind === "multipleOf" && util.isInteger(ch.value));
  }
  get isFinite() {
    let max = null;
    let min = null;
    for (const ch of this._def.checks) {
      if (ch.kind === "finite" || ch.kind === "int" || ch.kind === "multipleOf") {
        return true;
      } else if (ch.kind === "min") {
        if (min === null || ch.value > min)
          min = ch.value;
      } else if (ch.kind === "max") {
        if (max === null || ch.value < max)
          max = ch.value;
      }
    }
    return Number.isFinite(min) && Number.isFinite(max);
  }
};
ZodNumber.create = (params) => {
  return new ZodNumber({
    checks: [],
    typeName: ZodFirstPartyTypeKind.ZodNumber,
    coerce: params?.coerce || false,
    ...processCreateParams(params)
  });
};
var ZodBigInt = class _ZodBigInt extends ZodType {
  constructor() {
    super(...arguments);
    this.min = this.gte;
    this.max = this.lte;
  }
  _parse(input) {
    if (this._def.coerce) {
      try {
        input.data = BigInt(input.data);
      } catch {
        return this._getInvalidInput(input);
      }
    }
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.bigint) {
      return this._getInvalidInput(input);
    }
    let ctx = void 0;
    const status = new ParseStatus();
    for (const check2 of this._def.checks) {
      if (check2.kind === "min") {
        const tooSmall = check2.inclusive ? input.data < check2.value : input.data <= check2.value;
        if (tooSmall) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.too_small,
            type: "bigint",
            minimum: check2.value,
            inclusive: check2.inclusive,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "max") {
        const tooBig = check2.inclusive ? input.data > check2.value : input.data >= check2.value;
        if (tooBig) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.too_big,
            type: "bigint",
            maximum: check2.value,
            inclusive: check2.inclusive,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "multipleOf") {
        if (input.data % check2.value !== BigInt(0)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.not_multiple_of,
            multipleOf: check2.value,
            message: check2.message
          });
          status.dirty();
        }
      } else {
        util.assertNever(check2);
      }
    }
    return { status: status.value, value: input.data };
  }
  _getInvalidInput(input) {
    const ctx = this._getOrReturnCtx(input);
    addIssueToContext(ctx, {
      code: ZodIssueCode.invalid_type,
      expected: ZodParsedType.bigint,
      received: ctx.parsedType
    });
    return INVALID;
  }
  gte(value, message2) {
    return this.setLimit("min", value, true, errorUtil.toString(message2));
  }
  gt(value, message2) {
    return this.setLimit("min", value, false, errorUtil.toString(message2));
  }
  lte(value, message2) {
    return this.setLimit("max", value, true, errorUtil.toString(message2));
  }
  lt(value, message2) {
    return this.setLimit("max", value, false, errorUtil.toString(message2));
  }
  setLimit(kind, value, inclusive, message2) {
    return new _ZodBigInt({
      ...this._def,
      checks: [
        ...this._def.checks,
        {
          kind,
          value,
          inclusive,
          message: errorUtil.toString(message2)
        }
      ]
    });
  }
  _addCheck(check2) {
    return new _ZodBigInt({
      ...this._def,
      checks: [...this._def.checks, check2]
    });
  }
  positive(message2) {
    return this._addCheck({
      kind: "min",
      value: BigInt(0),
      inclusive: false,
      message: errorUtil.toString(message2)
    });
  }
  negative(message2) {
    return this._addCheck({
      kind: "max",
      value: BigInt(0),
      inclusive: false,
      message: errorUtil.toString(message2)
    });
  }
  nonpositive(message2) {
    return this._addCheck({
      kind: "max",
      value: BigInt(0),
      inclusive: true,
      message: errorUtil.toString(message2)
    });
  }
  nonnegative(message2) {
    return this._addCheck({
      kind: "min",
      value: BigInt(0),
      inclusive: true,
      message: errorUtil.toString(message2)
    });
  }
  multipleOf(value, message2) {
    return this._addCheck({
      kind: "multipleOf",
      value,
      message: errorUtil.toString(message2)
    });
  }
  get minValue() {
    let min = null;
    for (const ch of this._def.checks) {
      if (ch.kind === "min") {
        if (min === null || ch.value > min)
          min = ch.value;
      }
    }
    return min;
  }
  get maxValue() {
    let max = null;
    for (const ch of this._def.checks) {
      if (ch.kind === "max") {
        if (max === null || ch.value < max)
          max = ch.value;
      }
    }
    return max;
  }
};
ZodBigInt.create = (params) => {
  return new ZodBigInt({
    checks: [],
    typeName: ZodFirstPartyTypeKind.ZodBigInt,
    coerce: params?.coerce ?? false,
    ...processCreateParams(params)
  });
};
var ZodBoolean = class extends ZodType {
  _parse(input) {
    if (this._def.coerce) {
      input.data = Boolean(input.data);
    }
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.boolean) {
      const ctx = this._getOrReturnCtx(input);
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.boolean,
        received: ctx.parsedType
      });
      return INVALID;
    }
    return OK(input.data);
  }
};
ZodBoolean.create = (params) => {
  return new ZodBoolean({
    typeName: ZodFirstPartyTypeKind.ZodBoolean,
    coerce: params?.coerce || false,
    ...processCreateParams(params)
  });
};
var ZodDate = class _ZodDate extends ZodType {
  _parse(input) {
    if (this._def.coerce) {
      input.data = new Date(input.data);
    }
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.date) {
      const ctx2 = this._getOrReturnCtx(input);
      addIssueToContext(ctx2, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.date,
        received: ctx2.parsedType
      });
      return INVALID;
    }
    if (Number.isNaN(input.data.getTime())) {
      const ctx2 = this._getOrReturnCtx(input);
      addIssueToContext(ctx2, {
        code: ZodIssueCode.invalid_date
      });
      return INVALID;
    }
    const status = new ParseStatus();
    let ctx = void 0;
    for (const check2 of this._def.checks) {
      if (check2.kind === "min") {
        if (input.data.getTime() < check2.value) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.too_small,
            message: check2.message,
            inclusive: true,
            exact: false,
            minimum: check2.value,
            type: "date"
          });
          status.dirty();
        }
      } else if (check2.kind === "max") {
        if (input.data.getTime() > check2.value) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.too_big,
            message: check2.message,
            inclusive: true,
            exact: false,
            maximum: check2.value,
            type: "date"
          });
          status.dirty();
        }
      } else {
        util.assertNever(check2);
      }
    }
    return {
      status: status.value,
      value: new Date(input.data.getTime())
    };
  }
  _addCheck(check2) {
    return new _ZodDate({
      ...this._def,
      checks: [...this._def.checks, check2]
    });
  }
  min(minDate, message2) {
    return this._addCheck({
      kind: "min",
      value: minDate.getTime(),
      message: errorUtil.toString(message2)
    });
  }
  max(maxDate, message2) {
    return this._addCheck({
      kind: "max",
      value: maxDate.getTime(),
      message: errorUtil.toString(message2)
    });
  }
  get minDate() {
    let min = null;
    for (const ch of this._def.checks) {
      if (ch.kind === "min") {
        if (min === null || ch.value > min)
          min = ch.value;
      }
    }
    return min != null ? new Date(min) : null;
  }
  get maxDate() {
    let max = null;
    for (const ch of this._def.checks) {
      if (ch.kind === "max") {
        if (max === null || ch.value < max)
          max = ch.value;
      }
    }
    return max != null ? new Date(max) : null;
  }
};
ZodDate.create = (params) => {
  return new ZodDate({
    checks: [],
    coerce: params?.coerce || false,
    typeName: ZodFirstPartyTypeKind.ZodDate,
    ...processCreateParams(params)
  });
};
var ZodSymbol = class extends ZodType {
  _parse(input) {
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.symbol) {
      const ctx = this._getOrReturnCtx(input);
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.symbol,
        received: ctx.parsedType
      });
      return INVALID;
    }
    return OK(input.data);
  }
};
ZodSymbol.create = (params) => {
  return new ZodSymbol({
    typeName: ZodFirstPartyTypeKind.ZodSymbol,
    ...processCreateParams(params)
  });
};
var ZodUndefined = class extends ZodType {
  _parse(input) {
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.undefined) {
      const ctx = this._getOrReturnCtx(input);
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.undefined,
        received: ctx.parsedType
      });
      return INVALID;
    }
    return OK(input.data);
  }
};
ZodUndefined.create = (params) => {
  return new ZodUndefined({
    typeName: ZodFirstPartyTypeKind.ZodUndefined,
    ...processCreateParams(params)
  });
};
var ZodNull = class extends ZodType {
  _parse(input) {
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.null) {
      const ctx = this._getOrReturnCtx(input);
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.null,
        received: ctx.parsedType
      });
      return INVALID;
    }
    return OK(input.data);
  }
};
ZodNull.create = (params) => {
  return new ZodNull({
    typeName: ZodFirstPartyTypeKind.ZodNull,
    ...processCreateParams(params)
  });
};
var ZodAny = class extends ZodType {
  constructor() {
    super(...arguments);
    this._any = true;
  }
  _parse(input) {
    return OK(input.data);
  }
};
ZodAny.create = (params) => {
  return new ZodAny({
    typeName: ZodFirstPartyTypeKind.ZodAny,
    ...processCreateParams(params)
  });
};
var ZodUnknown = class extends ZodType {
  constructor() {
    super(...arguments);
    this._unknown = true;
  }
  _parse(input) {
    return OK(input.data);
  }
};
ZodUnknown.create = (params) => {
  return new ZodUnknown({
    typeName: ZodFirstPartyTypeKind.ZodUnknown,
    ...processCreateParams(params)
  });
};
var ZodNever = class extends ZodType {
  _parse(input) {
    const ctx = this._getOrReturnCtx(input);
    addIssueToContext(ctx, {
      code: ZodIssueCode.invalid_type,
      expected: ZodParsedType.never,
      received: ctx.parsedType
    });
    return INVALID;
  }
};
ZodNever.create = (params) => {
  return new ZodNever({
    typeName: ZodFirstPartyTypeKind.ZodNever,
    ...processCreateParams(params)
  });
};
var ZodVoid = class extends ZodType {
  _parse(input) {
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.undefined) {
      const ctx = this._getOrReturnCtx(input);
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.void,
        received: ctx.parsedType
      });
      return INVALID;
    }
    return OK(input.data);
  }
};
ZodVoid.create = (params) => {
  return new ZodVoid({
    typeName: ZodFirstPartyTypeKind.ZodVoid,
    ...processCreateParams(params)
  });
};
var ZodArray = class _ZodArray extends ZodType {
  _parse(input) {
    const { ctx, status } = this._processInputParams(input);
    const def = this._def;
    if (ctx.parsedType !== ZodParsedType.array) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.array,
        received: ctx.parsedType
      });
      return INVALID;
    }
    if (def.exactLength !== null) {
      const tooBig = ctx.data.length > def.exactLength.value;
      const tooSmall = ctx.data.length < def.exactLength.value;
      if (tooBig || tooSmall) {
        addIssueToContext(ctx, {
          code: tooBig ? ZodIssueCode.too_big : ZodIssueCode.too_small,
          minimum: tooSmall ? def.exactLength.value : void 0,
          maximum: tooBig ? def.exactLength.value : void 0,
          type: "array",
          inclusive: true,
          exact: true,
          message: def.exactLength.message
        });
        status.dirty();
      }
    }
    if (def.minLength !== null) {
      if (ctx.data.length < def.minLength.value) {
        addIssueToContext(ctx, {
          code: ZodIssueCode.too_small,
          minimum: def.minLength.value,
          type: "array",
          inclusive: true,
          exact: false,
          message: def.minLength.message
        });
        status.dirty();
      }
    }
    if (def.maxLength !== null) {
      if (ctx.data.length > def.maxLength.value) {
        addIssueToContext(ctx, {
          code: ZodIssueCode.too_big,
          maximum: def.maxLength.value,
          type: "array",
          inclusive: true,
          exact: false,
          message: def.maxLength.message
        });
        status.dirty();
      }
    }
    if (ctx.common.async) {
      return Promise.all([...ctx.data].map((item, i) => {
        return def.type._parseAsync(new ParseInputLazyPath(ctx, item, ctx.path, i));
      })).then((result3) => {
        return ParseStatus.mergeArray(status, result3);
      });
    }
    const result2 = [...ctx.data].map((item, i) => {
      return def.type._parseSync(new ParseInputLazyPath(ctx, item, ctx.path, i));
    });
    return ParseStatus.mergeArray(status, result2);
  }
  get element() {
    return this._def.type;
  }
  min(minLength, message2) {
    return new _ZodArray({
      ...this._def,
      minLength: { value: minLength, message: errorUtil.toString(message2) }
    });
  }
  max(maxLength, message2) {
    return new _ZodArray({
      ...this._def,
      maxLength: { value: maxLength, message: errorUtil.toString(message2) }
    });
  }
  length(len, message2) {
    return new _ZodArray({
      ...this._def,
      exactLength: { value: len, message: errorUtil.toString(message2) }
    });
  }
  nonempty(message2) {
    return this.min(1, message2);
  }
};
ZodArray.create = (schema, params) => {
  return new ZodArray({
    type: schema,
    minLength: null,
    maxLength: null,
    exactLength: null,
    typeName: ZodFirstPartyTypeKind.ZodArray,
    ...processCreateParams(params)
  });
};
function deepPartialify(schema) {
  if (schema instanceof ZodObject) {
    const newShape = {};
    for (const key in schema.shape) {
      const fieldSchema = schema.shape[key];
      newShape[key] = ZodOptional.create(deepPartialify(fieldSchema));
    }
    return new ZodObject({
      ...schema._def,
      shape: () => newShape
    });
  } else if (schema instanceof ZodArray) {
    return new ZodArray({
      ...schema._def,
      type: deepPartialify(schema.element)
    });
  } else if (schema instanceof ZodOptional) {
    return ZodOptional.create(deepPartialify(schema.unwrap()));
  } else if (schema instanceof ZodNullable) {
    return ZodNullable.create(deepPartialify(schema.unwrap()));
  } else if (schema instanceof ZodTuple) {
    return ZodTuple.create(schema.items.map((item) => deepPartialify(item)));
  } else {
    return schema;
  }
}
var ZodObject = class _ZodObject extends ZodType {
  constructor() {
    super(...arguments);
    this._cached = null;
    this.nonstrict = this.passthrough;
    this.augment = this.extend;
  }
  _getCached() {
    if (this._cached !== null)
      return this._cached;
    const shape2 = this._def.shape();
    const keys2 = util.objectKeys(shape2);
    this._cached = { shape: shape2, keys: keys2 };
    return this._cached;
  }
  _parse(input) {
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.object) {
      const ctx2 = this._getOrReturnCtx(input);
      addIssueToContext(ctx2, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.object,
        received: ctx2.parsedType
      });
      return INVALID;
    }
    const { status, ctx } = this._processInputParams(input);
    const { shape: shape2, keys: shapeKeys } = this._getCached();
    const extraKeys = [];
    if (!(this._def.catchall instanceof ZodNever && this._def.unknownKeys === "strip")) {
      for (const key in ctx.data) {
        if (!shapeKeys.includes(key)) {
          extraKeys.push(key);
        }
      }
    }
    const pairs = [];
    for (const key of shapeKeys) {
      const keyValidator = shape2[key];
      const value = ctx.data[key];
      pairs.push({
        key: { status: "valid", value: key },
        value: keyValidator._parse(new ParseInputLazyPath(ctx, value, ctx.path, key)),
        alwaysSet: key in ctx.data
      });
    }
    if (this._def.catchall instanceof ZodNever) {
      const unknownKeys = this._def.unknownKeys;
      if (unknownKeys === "passthrough") {
        for (const key of extraKeys) {
          pairs.push({
            key: { status: "valid", value: key },
            value: { status: "valid", value: ctx.data[key] }
          });
        }
      } else if (unknownKeys === "strict") {
        if (extraKeys.length > 0) {
          addIssueToContext(ctx, {
            code: ZodIssueCode.unrecognized_keys,
            keys: extraKeys
          });
          status.dirty();
        }
      } else if (unknownKeys === "strip") {
      } else {
        throw new Error(`Internal ZodObject error: invalid unknownKeys value.`);
      }
    } else {
      const catchall = this._def.catchall;
      for (const key of extraKeys) {
        const value = ctx.data[key];
        pairs.push({
          key: { status: "valid", value: key },
          value: catchall._parse(
            new ParseInputLazyPath(ctx, value, ctx.path, key)
            //, ctx.child(key), value, getParsedType(value)
          ),
          alwaysSet: key in ctx.data
        });
      }
    }
    if (ctx.common.async) {
      return Promise.resolve().then(async () => {
        const syncPairs = [];
        for (const pair of pairs) {
          const key = await pair.key;
          const value = await pair.value;
          syncPairs.push({
            key,
            value,
            alwaysSet: pair.alwaysSet
          });
        }
        return syncPairs;
      }).then((syncPairs) => {
        return ParseStatus.mergeObjectSync(status, syncPairs);
      });
    } else {
      return ParseStatus.mergeObjectSync(status, pairs);
    }
  }
  get shape() {
    return this._def.shape();
  }
  strict(message2) {
    errorUtil.errToObj;
    return new _ZodObject({
      ...this._def,
      unknownKeys: "strict",
      ...message2 !== void 0 ? {
        errorMap: (issue, ctx) => {
          const defaultError = this._def.errorMap?.(issue, ctx).message ?? ctx.defaultError;
          if (issue.code === "unrecognized_keys")
            return {
              message: errorUtil.errToObj(message2).message ?? defaultError
            };
          return {
            message: defaultError
          };
        }
      } : {}
    });
  }
  strip() {
    return new _ZodObject({
      ...this._def,
      unknownKeys: "strip"
    });
  }
  passthrough() {
    return new _ZodObject({
      ...this._def,
      unknownKeys: "passthrough"
    });
  }
  // const AugmentFactory =
  //   <Def extends ZodObjectDef>(def: Def) =>
  //   <Augmentation extends ZodRawShape>(
  //     augmentation: Augmentation
  //   ): ZodObject<
  //     extendShape<ReturnType<Def["shape"]>, Augmentation>,
  //     Def["unknownKeys"],
  //     Def["catchall"]
  //   > => {
  //     return new ZodObject({
  //       ...def,
  //       shape: () => ({
  //         ...def.shape(),
  //         ...augmentation,
  //       }),
  //     }) as any;
  //   };
  extend(augmentation) {
    return new _ZodObject({
      ...this._def,
      shape: () => ({
        ...this._def.shape(),
        ...augmentation
      })
    });
  }
  /**
   * Prior to zod@1.0.12 there was a bug in the
   * inferred type of merged objects. Please
   * upgrade if you are experiencing issues.
   */
  merge(merging) {
    const merged = new _ZodObject({
      unknownKeys: merging._def.unknownKeys,
      catchall: merging._def.catchall,
      shape: () => ({
        ...this._def.shape(),
        ...merging._def.shape()
      }),
      typeName: ZodFirstPartyTypeKind.ZodObject
    });
    return merged;
  }
  // merge<
  //   Incoming extends AnyZodObject,
  //   Augmentation extends Incoming["shape"],
  //   NewOutput extends {
  //     [k in keyof Augmentation | keyof Output]: k extends keyof Augmentation
  //       ? Augmentation[k]["_output"]
  //       : k extends keyof Output
  //       ? Output[k]
  //       : never;
  //   },
  //   NewInput extends {
  //     [k in keyof Augmentation | keyof Input]: k extends keyof Augmentation
  //       ? Augmentation[k]["_input"]
  //       : k extends keyof Input
  //       ? Input[k]
  //       : never;
  //   }
  // >(
  //   merging: Incoming
  // ): ZodObject<
  //   extendShape<T, ReturnType<Incoming["_def"]["shape"]>>,
  //   Incoming["_def"]["unknownKeys"],
  //   Incoming["_def"]["catchall"],
  //   NewOutput,
  //   NewInput
  // > {
  //   const merged: any = new ZodObject({
  //     unknownKeys: merging._def.unknownKeys,
  //     catchall: merging._def.catchall,
  //     shape: () =>
  //       objectUtil.mergeShapes(this._def.shape(), merging._def.shape()),
  //     typeName: ZodFirstPartyTypeKind.ZodObject,
  //   }) as any;
  //   return merged;
  // }
  setKey(key, schema) {
    return this.augment({ [key]: schema });
  }
  // merge<Incoming extends AnyZodObject>(
  //   merging: Incoming
  // ): //ZodObject<T & Incoming["_shape"], UnknownKeys, Catchall> = (merging) => {
  // ZodObject<
  //   extendShape<T, ReturnType<Incoming["_def"]["shape"]>>,
  //   Incoming["_def"]["unknownKeys"],
  //   Incoming["_def"]["catchall"]
  // > {
  //   // const mergedShape = objectUtil.mergeShapes(
  //   //   this._def.shape(),
  //   //   merging._def.shape()
  //   // );
  //   const merged: any = new ZodObject({
  //     unknownKeys: merging._def.unknownKeys,
  //     catchall: merging._def.catchall,
  //     shape: () =>
  //       objectUtil.mergeShapes(this._def.shape(), merging._def.shape()),
  //     typeName: ZodFirstPartyTypeKind.ZodObject,
  //   }) as any;
  //   return merged;
  // }
  catchall(index) {
    return new _ZodObject({
      ...this._def,
      catchall: index
    });
  }
  pick(mask) {
    const shape2 = {};
    for (const key of util.objectKeys(mask)) {
      if (mask[key] && this.shape[key]) {
        shape2[key] = this.shape[key];
      }
    }
    return new _ZodObject({
      ...this._def,
      shape: () => shape2
    });
  }
  omit(mask) {
    const shape2 = {};
    for (const key of util.objectKeys(this.shape)) {
      if (!mask[key]) {
        shape2[key] = this.shape[key];
      }
    }
    return new _ZodObject({
      ...this._def,
      shape: () => shape2
    });
  }
  /**
   * @deprecated
   */
  deepPartial() {
    return deepPartialify(this);
  }
  partial(mask) {
    const newShape = {};
    for (const key of util.objectKeys(this.shape)) {
      const fieldSchema = this.shape[key];
      if (mask && !mask[key]) {
        newShape[key] = fieldSchema;
      } else {
        newShape[key] = fieldSchema.optional();
      }
    }
    return new _ZodObject({
      ...this._def,
      shape: () => newShape
    });
  }
  required(mask) {
    const newShape = {};
    for (const key of util.objectKeys(this.shape)) {
      if (mask && !mask[key]) {
        newShape[key] = this.shape[key];
      } else {
        const fieldSchema = this.shape[key];
        let newField = fieldSchema;
        while (newField instanceof ZodOptional) {
          newField = newField._def.innerType;
        }
        newShape[key] = newField;
      }
    }
    return new _ZodObject({
      ...this._def,
      shape: () => newShape
    });
  }
  keyof() {
    return createZodEnum(util.objectKeys(this.shape));
  }
};
ZodObject.create = (shape2, params) => {
  return new ZodObject({
    shape: () => shape2,
    unknownKeys: "strip",
    catchall: ZodNever.create(),
    typeName: ZodFirstPartyTypeKind.ZodObject,
    ...processCreateParams(params)
  });
};
ZodObject.strictCreate = (shape2, params) => {
  return new ZodObject({
    shape: () => shape2,
    unknownKeys: "strict",
    catchall: ZodNever.create(),
    typeName: ZodFirstPartyTypeKind.ZodObject,
    ...processCreateParams(params)
  });
};
ZodObject.lazycreate = (shape2, params) => {
  return new ZodObject({
    shape: shape2,
    unknownKeys: "strip",
    catchall: ZodNever.create(),
    typeName: ZodFirstPartyTypeKind.ZodObject,
    ...processCreateParams(params)
  });
};
var ZodUnion = class extends ZodType {
  _parse(input) {
    const { ctx } = this._processInputParams(input);
    const options2 = this._def.options;
    function handleResults(results) {
      for (const result2 of results) {
        if (result2.result.status === "valid") {
          return result2.result;
        }
      }
      for (const result2 of results) {
        if (result2.result.status === "dirty") {
          ctx.common.issues.push(...result2.ctx.common.issues);
          return result2.result;
        }
      }
      const unionErrors = results.map((result2) => new ZodError(result2.ctx.common.issues));
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_union,
        unionErrors
      });
      return INVALID;
    }
    if (ctx.common.async) {
      return Promise.all(options2.map(async (option) => {
        const childCtx = {
          ...ctx,
          common: {
            ...ctx.common,
            issues: []
          },
          parent: null
        };
        return {
          result: await option._parseAsync({
            data: ctx.data,
            path: ctx.path,
            parent: childCtx
          }),
          ctx: childCtx
        };
      })).then(handleResults);
    } else {
      let dirty = void 0;
      const issues = [];
      for (const option of options2) {
        const childCtx = {
          ...ctx,
          common: {
            ...ctx.common,
            issues: []
          },
          parent: null
        };
        const result2 = option._parseSync({
          data: ctx.data,
          path: ctx.path,
          parent: childCtx
        });
        if (result2.status === "valid") {
          return result2;
        } else if (result2.status === "dirty" && !dirty) {
          dirty = { result: result2, ctx: childCtx };
        }
        if (childCtx.common.issues.length) {
          issues.push(childCtx.common.issues);
        }
      }
      if (dirty) {
        ctx.common.issues.push(...dirty.ctx.common.issues);
        return dirty.result;
      }
      const unionErrors = issues.map((issues2) => new ZodError(issues2));
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_union,
        unionErrors
      });
      return INVALID;
    }
  }
  get options() {
    return this._def.options;
  }
};
ZodUnion.create = (types2, params) => {
  return new ZodUnion({
    options: types2,
    typeName: ZodFirstPartyTypeKind.ZodUnion,
    ...processCreateParams(params)
  });
};
var getDiscriminator = (type) => {
  if (type instanceof ZodLazy) {
    return getDiscriminator(type.schema);
  } else if (type instanceof ZodEffects) {
    return getDiscriminator(type.innerType());
  } else if (type instanceof ZodLiteral) {
    return [type.value];
  } else if (type instanceof ZodEnum) {
    return type.options;
  } else if (type instanceof ZodNativeEnum) {
    return util.objectValues(type.enum);
  } else if (type instanceof ZodDefault) {
    return getDiscriminator(type._def.innerType);
  } else if (type instanceof ZodUndefined) {
    return [void 0];
  } else if (type instanceof ZodNull) {
    return [null];
  } else if (type instanceof ZodOptional) {
    return [void 0, ...getDiscriminator(type.unwrap())];
  } else if (type instanceof ZodNullable) {
    return [null, ...getDiscriminator(type.unwrap())];
  } else if (type instanceof ZodBranded) {
    return getDiscriminator(type.unwrap());
  } else if (type instanceof ZodReadonly) {
    return getDiscriminator(type.unwrap());
  } else if (type instanceof ZodCatch) {
    return getDiscriminator(type._def.innerType);
  } else {
    return [];
  }
};
var ZodDiscriminatedUnion = class _ZodDiscriminatedUnion extends ZodType {
  _parse(input) {
    const { ctx } = this._processInputParams(input);
    if (ctx.parsedType !== ZodParsedType.object) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.object,
        received: ctx.parsedType
      });
      return INVALID;
    }
    const discriminator = this.discriminator;
    const discriminatorValue = ctx.data[discriminator];
    const option = this.optionsMap.get(discriminatorValue);
    if (!option) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_union_discriminator,
        options: Array.from(this.optionsMap.keys()),
        path: [discriminator]
      });
      return INVALID;
    }
    if (ctx.common.async) {
      return option._parseAsync({
        data: ctx.data,
        path: ctx.path,
        parent: ctx
      });
    } else {
      return option._parseSync({
        data: ctx.data,
        path: ctx.path,
        parent: ctx
      });
    }
  }
  get discriminator() {
    return this._def.discriminator;
  }
  get options() {
    return this._def.options;
  }
  get optionsMap() {
    return this._def.optionsMap;
  }
  /**
   * The constructor of the discriminated union schema. Its behaviour is very similar to that of the normal z.union() constructor.
   * However, it only allows a union of objects, all of which need to share a discriminator property. This property must
   * have a different value for each object in the union.
   * @param discriminator the name of the discriminator property
   * @param types an array of object schemas
   * @param params
   */
  static create(discriminator, options2, params) {
    const optionsMap = /* @__PURE__ */ new Map();
    for (const type of options2) {
      const discriminatorValues = getDiscriminator(type.shape[discriminator]);
      if (!discriminatorValues.length) {
        throw new Error(`A discriminator value for key \`${discriminator}\` could not be extracted from all schema options`);
      }
      for (const value of discriminatorValues) {
        if (optionsMap.has(value)) {
          throw new Error(`Discriminator property ${String(discriminator)} has duplicate value ${String(value)}`);
        }
        optionsMap.set(value, type);
      }
    }
    return new _ZodDiscriminatedUnion({
      typeName: ZodFirstPartyTypeKind.ZodDiscriminatedUnion,
      discriminator,
      options: options2,
      optionsMap,
      ...processCreateParams(params)
    });
  }
};
function mergeValues(a, b) {
  const aType = getParsedType(a);
  const bType = getParsedType(b);
  if (a === b) {
    return { valid: true, data: a };
  } else if (aType === ZodParsedType.object && bType === ZodParsedType.object) {
    const bKeys = util.objectKeys(b);
    const sharedKeys = util.objectKeys(a).filter((key) => bKeys.indexOf(key) !== -1);
    const newObj = { ...a, ...b };
    for (const key of sharedKeys) {
      const sharedValue = mergeValues(a[key], b[key]);
      if (!sharedValue.valid) {
        return { valid: false };
      }
      newObj[key] = sharedValue.data;
    }
    return { valid: true, data: newObj };
  } else if (aType === ZodParsedType.array && bType === ZodParsedType.array) {
    if (a.length !== b.length) {
      return { valid: false };
    }
    const newArray = [];
    for (let index = 0; index < a.length; index++) {
      const itemA = a[index];
      const itemB = b[index];
      const sharedValue = mergeValues(itemA, itemB);
      if (!sharedValue.valid) {
        return { valid: false };
      }
      newArray.push(sharedValue.data);
    }
    return { valid: true, data: newArray };
  } else if (aType === ZodParsedType.date && bType === ZodParsedType.date && +a === +b) {
    return { valid: true, data: a };
  } else {
    return { valid: false };
  }
}
var ZodIntersection = class extends ZodType {
  _parse(input) {
    const { status, ctx } = this._processInputParams(input);
    const handleParsed = (parsedLeft, parsedRight) => {
      if (isAborted(parsedLeft) || isAborted(parsedRight)) {
        return INVALID;
      }
      const merged = mergeValues(parsedLeft.value, parsedRight.value);
      if (!merged.valid) {
        addIssueToContext(ctx, {
          code: ZodIssueCode.invalid_intersection_types
        });
        return INVALID;
      }
      if (isDirty(parsedLeft) || isDirty(parsedRight)) {
        status.dirty();
      }
      return { status: status.value, value: merged.data };
    };
    if (ctx.common.async) {
      return Promise.all([
        this._def.left._parseAsync({
          data: ctx.data,
          path: ctx.path,
          parent: ctx
        }),
        this._def.right._parseAsync({
          data: ctx.data,
          path: ctx.path,
          parent: ctx
        })
      ]).then(([left, right]) => handleParsed(left, right));
    } else {
      return handleParsed(this._def.left._parseSync({
        data: ctx.data,
        path: ctx.path,
        parent: ctx
      }), this._def.right._parseSync({
        data: ctx.data,
        path: ctx.path,
        parent: ctx
      }));
    }
  }
};
ZodIntersection.create = (left, right, params) => {
  return new ZodIntersection({
    left,
    right,
    typeName: ZodFirstPartyTypeKind.ZodIntersection,
    ...processCreateParams(params)
  });
};
var ZodTuple = class _ZodTuple extends ZodType {
  _parse(input) {
    const { status, ctx } = this._processInputParams(input);
    if (ctx.parsedType !== ZodParsedType.array) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.array,
        received: ctx.parsedType
      });
      return INVALID;
    }
    if (ctx.data.length < this._def.items.length) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.too_small,
        minimum: this._def.items.length,
        inclusive: true,
        exact: false,
        type: "array"
      });
      return INVALID;
    }
    const rest = this._def.rest;
    if (!rest && ctx.data.length > this._def.items.length) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.too_big,
        maximum: this._def.items.length,
        inclusive: true,
        exact: false,
        type: "array"
      });
      status.dirty();
    }
    const items = [...ctx.data].map((item, itemIndex) => {
      const schema = this._def.items[itemIndex] || this._def.rest;
      if (!schema)
        return null;
      return schema._parse(new ParseInputLazyPath(ctx, item, ctx.path, itemIndex));
    }).filter((x) => !!x);
    if (ctx.common.async) {
      return Promise.all(items).then((results) => {
        return ParseStatus.mergeArray(status, results);
      });
    } else {
      return ParseStatus.mergeArray(status, items);
    }
  }
  get items() {
    return this._def.items;
  }
  rest(rest) {
    return new _ZodTuple({
      ...this._def,
      rest
    });
  }
};
ZodTuple.create = (schemas, params) => {
  if (!Array.isArray(schemas)) {
    throw new Error("You must pass an array of schemas to z.tuple([ ... ])");
  }
  return new ZodTuple({
    items: schemas,
    typeName: ZodFirstPartyTypeKind.ZodTuple,
    rest: null,
    ...processCreateParams(params)
  });
};
var ZodRecord = class _ZodRecord extends ZodType {
  get keySchema() {
    return this._def.keyType;
  }
  get valueSchema() {
    return this._def.valueType;
  }
  _parse(input) {
    const { status, ctx } = this._processInputParams(input);
    if (ctx.parsedType !== ZodParsedType.object) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.object,
        received: ctx.parsedType
      });
      return INVALID;
    }
    const pairs = [];
    const keyType = this._def.keyType;
    const valueType = this._def.valueType;
    for (const key in ctx.data) {
      pairs.push({
        key: keyType._parse(new ParseInputLazyPath(ctx, key, ctx.path, key)),
        value: valueType._parse(new ParseInputLazyPath(ctx, ctx.data[key], ctx.path, key)),
        alwaysSet: key in ctx.data
      });
    }
    if (ctx.common.async) {
      return ParseStatus.mergeObjectAsync(status, pairs);
    } else {
      return ParseStatus.mergeObjectSync(status, pairs);
    }
  }
  get element() {
    return this._def.valueType;
  }
  static create(first, second, third) {
    if (second instanceof ZodType) {
      return new _ZodRecord({
        keyType: first,
        valueType: second,
        typeName: ZodFirstPartyTypeKind.ZodRecord,
        ...processCreateParams(third)
      });
    }
    return new _ZodRecord({
      keyType: ZodString.create(),
      valueType: first,
      typeName: ZodFirstPartyTypeKind.ZodRecord,
      ...processCreateParams(second)
    });
  }
};
var ZodMap = class extends ZodType {
  get keySchema() {
    return this._def.keyType;
  }
  get valueSchema() {
    return this._def.valueType;
  }
  _parse(input) {
    const { status, ctx } = this._processInputParams(input);
    if (ctx.parsedType !== ZodParsedType.map) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.map,
        received: ctx.parsedType
      });
      return INVALID;
    }
    const keyType = this._def.keyType;
    const valueType = this._def.valueType;
    const pairs = [...ctx.data.entries()].map(([key, value], index) => {
      return {
        key: keyType._parse(new ParseInputLazyPath(ctx, key, ctx.path, [index, "key"])),
        value: valueType._parse(new ParseInputLazyPath(ctx, value, ctx.path, [index, "value"]))
      };
    });
    if (ctx.common.async) {
      const finalMap = /* @__PURE__ */ new Map();
      return Promise.resolve().then(async () => {
        for (const pair of pairs) {
          const key = await pair.key;
          const value = await pair.value;
          if (key.status === "aborted" || value.status === "aborted") {
            return INVALID;
          }
          if (key.status === "dirty" || value.status === "dirty") {
            status.dirty();
          }
          finalMap.set(key.value, value.value);
        }
        return { status: status.value, value: finalMap };
      });
    } else {
      const finalMap = /* @__PURE__ */ new Map();
      for (const pair of pairs) {
        const key = pair.key;
        const value = pair.value;
        if (key.status === "aborted" || value.status === "aborted") {
          return INVALID;
        }
        if (key.status === "dirty" || value.status === "dirty") {
          status.dirty();
        }
        finalMap.set(key.value, value.value);
      }
      return { status: status.value, value: finalMap };
    }
  }
};
ZodMap.create = (keyType, valueType, params) => {
  return new ZodMap({
    valueType,
    keyType,
    typeName: ZodFirstPartyTypeKind.ZodMap,
    ...processCreateParams(params)
  });
};
var ZodSet = class _ZodSet extends ZodType {
  _parse(input) {
    const { status, ctx } = this._processInputParams(input);
    if (ctx.parsedType !== ZodParsedType.set) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.set,
        received: ctx.parsedType
      });
      return INVALID;
    }
    const def = this._def;
    if (def.minSize !== null) {
      if (ctx.data.size < def.minSize.value) {
        addIssueToContext(ctx, {
          code: ZodIssueCode.too_small,
          minimum: def.minSize.value,
          type: "set",
          inclusive: true,
          exact: false,
          message: def.minSize.message
        });
        status.dirty();
      }
    }
    if (def.maxSize !== null) {
      if (ctx.data.size > def.maxSize.value) {
        addIssueToContext(ctx, {
          code: ZodIssueCode.too_big,
          maximum: def.maxSize.value,
          type: "set",
          inclusive: true,
          exact: false,
          message: def.maxSize.message
        });
        status.dirty();
      }
    }
    const valueType = this._def.valueType;
    function finalizeSet(elements2) {
      const parsedSet = /* @__PURE__ */ new Set();
      for (const element of elements2) {
        if (element.status === "aborted")
          return INVALID;
        if (element.status === "dirty")
          status.dirty();
        parsedSet.add(element.value);
      }
      return { status: status.value, value: parsedSet };
    }
    const elements = [...ctx.data.values()].map((item, i) => valueType._parse(new ParseInputLazyPath(ctx, item, ctx.path, i)));
    if (ctx.common.async) {
      return Promise.all(elements).then((elements2) => finalizeSet(elements2));
    } else {
      return finalizeSet(elements);
    }
  }
  min(minSize, message2) {
    return new _ZodSet({
      ...this._def,
      minSize: { value: minSize, message: errorUtil.toString(message2) }
    });
  }
  max(maxSize, message2) {
    return new _ZodSet({
      ...this._def,
      maxSize: { value: maxSize, message: errorUtil.toString(message2) }
    });
  }
  size(size, message2) {
    return this.min(size, message2).max(size, message2);
  }
  nonempty(message2) {
    return this.min(1, message2);
  }
};
ZodSet.create = (valueType, params) => {
  return new ZodSet({
    valueType,
    minSize: null,
    maxSize: null,
    typeName: ZodFirstPartyTypeKind.ZodSet,
    ...processCreateParams(params)
  });
};
var ZodFunction = class _ZodFunction extends ZodType {
  constructor() {
    super(...arguments);
    this.validate = this.implement;
  }
  _parse(input) {
    const { ctx } = this._processInputParams(input);
    if (ctx.parsedType !== ZodParsedType.function) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.function,
        received: ctx.parsedType
      });
      return INVALID;
    }
    function makeArgsIssue(args, error) {
      return makeIssue({
        data: args,
        path: ctx.path,
        errorMaps: [ctx.common.contextualErrorMap, ctx.schemaErrorMap, getErrorMap(), en_default].filter((x) => !!x),
        issueData: {
          code: ZodIssueCode.invalid_arguments,
          argumentsError: error
        }
      });
    }
    function makeReturnsIssue(returns, error) {
      return makeIssue({
        data: returns,
        path: ctx.path,
        errorMaps: [ctx.common.contextualErrorMap, ctx.schemaErrorMap, getErrorMap(), en_default].filter((x) => !!x),
        issueData: {
          code: ZodIssueCode.invalid_return_type,
          returnTypeError: error
        }
      });
    }
    const params = { errorMap: ctx.common.contextualErrorMap };
    const fn = ctx.data;
    if (this._def.returns instanceof ZodPromise) {
      const me = this;
      return OK(async function(...args) {
        const error = new ZodError([]);
        const parsedArgs = await me._def.args.parseAsync(args, params).catch((e) => {
          error.addIssue(makeArgsIssue(args, e));
          throw error;
        });
        const result2 = await Reflect.apply(fn, this, parsedArgs);
        const parsedReturns = await me._def.returns._def.type.parseAsync(result2, params).catch((e) => {
          error.addIssue(makeReturnsIssue(result2, e));
          throw error;
        });
        return parsedReturns;
      });
    } else {
      const me = this;
      return OK(function(...args) {
        const parsedArgs = me._def.args.safeParse(args, params);
        if (!parsedArgs.success) {
          throw new ZodError([makeArgsIssue(args, parsedArgs.error)]);
        }
        const result2 = Reflect.apply(fn, this, parsedArgs.data);
        const parsedReturns = me._def.returns.safeParse(result2, params);
        if (!parsedReturns.success) {
          throw new ZodError([makeReturnsIssue(result2, parsedReturns.error)]);
        }
        return parsedReturns.data;
      });
    }
  }
  parameters() {
    return this._def.args;
  }
  returnType() {
    return this._def.returns;
  }
  args(...items) {
    return new _ZodFunction({
      ...this._def,
      args: ZodTuple.create(items).rest(ZodUnknown.create())
    });
  }
  returns(returnType) {
    return new _ZodFunction({
      ...this._def,
      returns: returnType
    });
  }
  implement(func) {
    const validatedFunc = this.parse(func);
    return validatedFunc;
  }
  strictImplement(func) {
    const validatedFunc = this.parse(func);
    return validatedFunc;
  }
  static create(args, returns, params) {
    return new _ZodFunction({
      args: args ? args : ZodTuple.create([]).rest(ZodUnknown.create()),
      returns: returns || ZodUnknown.create(),
      typeName: ZodFirstPartyTypeKind.ZodFunction,
      ...processCreateParams(params)
    });
  }
};
var ZodLazy = class extends ZodType {
  get schema() {
    return this._def.getter();
  }
  _parse(input) {
    const { ctx } = this._processInputParams(input);
    const lazySchema = this._def.getter();
    return lazySchema._parse({ data: ctx.data, path: ctx.path, parent: ctx });
  }
};
ZodLazy.create = (getter, params) => {
  return new ZodLazy({
    getter,
    typeName: ZodFirstPartyTypeKind.ZodLazy,
    ...processCreateParams(params)
  });
};
var ZodLiteral = class extends ZodType {
  _parse(input) {
    if (input.data !== this._def.value) {
      const ctx = this._getOrReturnCtx(input);
      addIssueToContext(ctx, {
        received: ctx.data,
        code: ZodIssueCode.invalid_literal,
        expected: this._def.value
      });
      return INVALID;
    }
    return { status: "valid", value: input.data };
  }
  get value() {
    return this._def.value;
  }
};
ZodLiteral.create = (value, params) => {
  return new ZodLiteral({
    value,
    typeName: ZodFirstPartyTypeKind.ZodLiteral,
    ...processCreateParams(params)
  });
};
function createZodEnum(values, params) {
  return new ZodEnum({
    values,
    typeName: ZodFirstPartyTypeKind.ZodEnum,
    ...processCreateParams(params)
  });
}
var ZodEnum = class _ZodEnum extends ZodType {
  _parse(input) {
    if (typeof input.data !== "string") {
      const ctx = this._getOrReturnCtx(input);
      const expectedValues = this._def.values;
      addIssueToContext(ctx, {
        expected: util.joinValues(expectedValues),
        received: ctx.parsedType,
        code: ZodIssueCode.invalid_type
      });
      return INVALID;
    }
    if (!this._cache) {
      this._cache = new Set(this._def.values);
    }
    if (!this._cache.has(input.data)) {
      const ctx = this._getOrReturnCtx(input);
      const expectedValues = this._def.values;
      addIssueToContext(ctx, {
        received: ctx.data,
        code: ZodIssueCode.invalid_enum_value,
        options: expectedValues
      });
      return INVALID;
    }
    return OK(input.data);
  }
  get options() {
    return this._def.values;
  }
  get enum() {
    const enumValues = {};
    for (const val of this._def.values) {
      enumValues[val] = val;
    }
    return enumValues;
  }
  get Values() {
    const enumValues = {};
    for (const val of this._def.values) {
      enumValues[val] = val;
    }
    return enumValues;
  }
  get Enum() {
    const enumValues = {};
    for (const val of this._def.values) {
      enumValues[val] = val;
    }
    return enumValues;
  }
  extract(values, newDef = this._def) {
    return _ZodEnum.create(values, {
      ...this._def,
      ...newDef
    });
  }
  exclude(values, newDef = this._def) {
    return _ZodEnum.create(this.options.filter((opt) => !values.includes(opt)), {
      ...this._def,
      ...newDef
    });
  }
};
ZodEnum.create = createZodEnum;
var ZodNativeEnum = class extends ZodType {
  _parse(input) {
    const nativeEnumValues = util.getValidEnumValues(this._def.values);
    const ctx = this._getOrReturnCtx(input);
    if (ctx.parsedType !== ZodParsedType.string && ctx.parsedType !== ZodParsedType.number) {
      const expectedValues = util.objectValues(nativeEnumValues);
      addIssueToContext(ctx, {
        expected: util.joinValues(expectedValues),
        received: ctx.parsedType,
        code: ZodIssueCode.invalid_type
      });
      return INVALID;
    }
    if (!this._cache) {
      this._cache = new Set(util.getValidEnumValues(this._def.values));
    }
    if (!this._cache.has(input.data)) {
      const expectedValues = util.objectValues(nativeEnumValues);
      addIssueToContext(ctx, {
        received: ctx.data,
        code: ZodIssueCode.invalid_enum_value,
        options: expectedValues
      });
      return INVALID;
    }
    return OK(input.data);
  }
  get enum() {
    return this._def.values;
  }
};
ZodNativeEnum.create = (values, params) => {
  return new ZodNativeEnum({
    values,
    typeName: ZodFirstPartyTypeKind.ZodNativeEnum,
    ...processCreateParams(params)
  });
};
var ZodPromise = class extends ZodType {
  unwrap() {
    return this._def.type;
  }
  _parse(input) {
    const { ctx } = this._processInputParams(input);
    if (ctx.parsedType !== ZodParsedType.promise && ctx.common.async === false) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.promise,
        received: ctx.parsedType
      });
      return INVALID;
    }
    const promisified = ctx.parsedType === ZodParsedType.promise ? ctx.data : Promise.resolve(ctx.data);
    return OK(promisified.then((data) => {
      return this._def.type.parseAsync(data, {
        path: ctx.path,
        errorMap: ctx.common.contextualErrorMap
      });
    }));
  }
};
ZodPromise.create = (schema, params) => {
  return new ZodPromise({
    type: schema,
    typeName: ZodFirstPartyTypeKind.ZodPromise,
    ...processCreateParams(params)
  });
};
var ZodEffects = class extends ZodType {
  innerType() {
    return this._def.schema;
  }
  sourceType() {
    return this._def.schema._def.typeName === ZodFirstPartyTypeKind.ZodEffects ? this._def.schema.sourceType() : this._def.schema;
  }
  _parse(input) {
    const { status, ctx } = this._processInputParams(input);
    const effect = this._def.effect || null;
    const checkCtx = {
      addIssue: (arg) => {
        addIssueToContext(ctx, arg);
        if (arg.fatal) {
          status.abort();
        } else {
          status.dirty();
        }
      },
      get path() {
        return ctx.path;
      }
    };
    checkCtx.addIssue = checkCtx.addIssue.bind(checkCtx);
    if (effect.type === "preprocess") {
      const processed = effect.transform(ctx.data, checkCtx);
      if (ctx.common.async) {
        return Promise.resolve(processed).then(async (processed2) => {
          if (status.value === "aborted")
            return INVALID;
          const result2 = await this._def.schema._parseAsync({
            data: processed2,
            path: ctx.path,
            parent: ctx
          });
          if (result2.status === "aborted")
            return INVALID;
          if (result2.status === "dirty")
            return DIRTY(result2.value);
          if (status.value === "dirty")
            return DIRTY(result2.value);
          return result2;
        });
      } else {
        if (status.value === "aborted")
          return INVALID;
        const result2 = this._def.schema._parseSync({
          data: processed,
          path: ctx.path,
          parent: ctx
        });
        if (result2.status === "aborted")
          return INVALID;
        if (result2.status === "dirty")
          return DIRTY(result2.value);
        if (status.value === "dirty")
          return DIRTY(result2.value);
        return result2;
      }
    }
    if (effect.type === "refinement") {
      const executeRefinement = (acc) => {
        const result2 = effect.refinement(acc, checkCtx);
        if (ctx.common.async) {
          return Promise.resolve(result2);
        }
        if (result2 instanceof Promise) {
          throw new Error("Async refinement encountered during synchronous parse operation. Use .parseAsync instead.");
        }
        return acc;
      };
      if (ctx.common.async === false) {
        const inner = this._def.schema._parseSync({
          data: ctx.data,
          path: ctx.path,
          parent: ctx
        });
        if (inner.status === "aborted")
          return INVALID;
        if (inner.status === "dirty")
          status.dirty();
        executeRefinement(inner.value);
        return { status: status.value, value: inner.value };
      } else {
        return this._def.schema._parseAsync({ data: ctx.data, path: ctx.path, parent: ctx }).then((inner) => {
          if (inner.status === "aborted")
            return INVALID;
          if (inner.status === "dirty")
            status.dirty();
          return executeRefinement(inner.value).then(() => {
            return { status: status.value, value: inner.value };
          });
        });
      }
    }
    if (effect.type === "transform") {
      if (ctx.common.async === false) {
        const base = this._def.schema._parseSync({
          data: ctx.data,
          path: ctx.path,
          parent: ctx
        });
        if (!isValid(base))
          return INVALID;
        const result2 = effect.transform(base.value, checkCtx);
        if (result2 instanceof Promise) {
          throw new Error(`Asynchronous transform encountered during synchronous parse operation. Use .parseAsync instead.`);
        }
        return { status: status.value, value: result2 };
      } else {
        return this._def.schema._parseAsync({ data: ctx.data, path: ctx.path, parent: ctx }).then((base) => {
          if (!isValid(base))
            return INVALID;
          return Promise.resolve(effect.transform(base.value, checkCtx)).then((result2) => ({
            status: status.value,
            value: result2
          }));
        });
      }
    }
    util.assertNever(effect);
  }
};
ZodEffects.create = (schema, effect, params) => {
  return new ZodEffects({
    schema,
    typeName: ZodFirstPartyTypeKind.ZodEffects,
    effect,
    ...processCreateParams(params)
  });
};
ZodEffects.createWithPreprocess = (preprocess, schema, params) => {
  return new ZodEffects({
    schema,
    effect: { type: "preprocess", transform: preprocess },
    typeName: ZodFirstPartyTypeKind.ZodEffects,
    ...processCreateParams(params)
  });
};
var ZodOptional = class extends ZodType {
  _parse(input) {
    const parsedType = this._getType(input);
    if (parsedType === ZodParsedType.undefined) {
      return OK(void 0);
    }
    return this._def.innerType._parse(input);
  }
  unwrap() {
    return this._def.innerType;
  }
};
ZodOptional.create = (type, params) => {
  return new ZodOptional({
    innerType: type,
    typeName: ZodFirstPartyTypeKind.ZodOptional,
    ...processCreateParams(params)
  });
};
var ZodNullable = class extends ZodType {
  _parse(input) {
    const parsedType = this._getType(input);
    if (parsedType === ZodParsedType.null) {
      return OK(null);
    }
    return this._def.innerType._parse(input);
  }
  unwrap() {
    return this._def.innerType;
  }
};
ZodNullable.create = (type, params) => {
  return new ZodNullable({
    innerType: type,
    typeName: ZodFirstPartyTypeKind.ZodNullable,
    ...processCreateParams(params)
  });
};
var ZodDefault = class extends ZodType {
  _parse(input) {
    const { ctx } = this._processInputParams(input);
    let data = ctx.data;
    if (ctx.parsedType === ZodParsedType.undefined) {
      data = this._def.defaultValue();
    }
    return this._def.innerType._parse({
      data,
      path: ctx.path,
      parent: ctx
    });
  }
  removeDefault() {
    return this._def.innerType;
  }
};
ZodDefault.create = (type, params) => {
  return new ZodDefault({
    innerType: type,
    typeName: ZodFirstPartyTypeKind.ZodDefault,
    defaultValue: typeof params.default === "function" ? params.default : () => params.default,
    ...processCreateParams(params)
  });
};
var ZodCatch = class extends ZodType {
  _parse(input) {
    const { ctx } = this._processInputParams(input);
    const newCtx = {
      ...ctx,
      common: {
        ...ctx.common,
        issues: []
      }
    };
    const result2 = this._def.innerType._parse({
      data: newCtx.data,
      path: newCtx.path,
      parent: {
        ...newCtx
      }
    });
    if (isAsync(result2)) {
      return result2.then((result3) => {
        return {
          status: "valid",
          value: result3.status === "valid" ? result3.value : this._def.catchValue({
            get error() {
              return new ZodError(newCtx.common.issues);
            },
            input: newCtx.data
          })
        };
      });
    } else {
      return {
        status: "valid",
        value: result2.status === "valid" ? result2.value : this._def.catchValue({
          get error() {
            return new ZodError(newCtx.common.issues);
          },
          input: newCtx.data
        })
      };
    }
  }
  removeCatch() {
    return this._def.innerType;
  }
};
ZodCatch.create = (type, params) => {
  return new ZodCatch({
    innerType: type,
    typeName: ZodFirstPartyTypeKind.ZodCatch,
    catchValue: typeof params.catch === "function" ? params.catch : () => params.catch,
    ...processCreateParams(params)
  });
};
var ZodNaN = class extends ZodType {
  _parse(input) {
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.nan) {
      const ctx = this._getOrReturnCtx(input);
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.nan,
        received: ctx.parsedType
      });
      return INVALID;
    }
    return { status: "valid", value: input.data };
  }
};
ZodNaN.create = (params) => {
  return new ZodNaN({
    typeName: ZodFirstPartyTypeKind.ZodNaN,
    ...processCreateParams(params)
  });
};
var ZodBranded = class extends ZodType {
  _parse(input) {
    const { ctx } = this._processInputParams(input);
    const data = ctx.data;
    return this._def.type._parse({
      data,
      path: ctx.path,
      parent: ctx
    });
  }
  unwrap() {
    return this._def.type;
  }
};
var ZodPipeline = class _ZodPipeline extends ZodType {
  _parse(input) {
    const { status, ctx } = this._processInputParams(input);
    if (ctx.common.async) {
      const handleAsync = async () => {
        const inResult = await this._def.in._parseAsync({
          data: ctx.data,
          path: ctx.path,
          parent: ctx
        });
        if (inResult.status === "aborted")
          return INVALID;
        if (inResult.status === "dirty") {
          status.dirty();
          return DIRTY(inResult.value);
        } else {
          return this._def.out._parseAsync({
            data: inResult.value,
            path: ctx.path,
            parent: ctx
          });
        }
      };
      return handleAsync();
    } else {
      const inResult = this._def.in._parseSync({
        data: ctx.data,
        path: ctx.path,
        parent: ctx
      });
      if (inResult.status === "aborted")
        return INVALID;
      if (inResult.status === "dirty") {
        status.dirty();
        return {
          status: "dirty",
          value: inResult.value
        };
      } else {
        return this._def.out._parseSync({
          data: inResult.value,
          path: ctx.path,
          parent: ctx
        });
      }
    }
  }
  static create(a, b) {
    return new _ZodPipeline({
      in: a,
      out: b,
      typeName: ZodFirstPartyTypeKind.ZodPipeline
    });
  }
};
var ZodReadonly = class extends ZodType {
  _parse(input) {
    const result2 = this._def.innerType._parse(input);
    const freeze = (data) => {
      if (isValid(data)) {
        data.value = Object.freeze(data.value);
      }
      return data;
    };
    return isAsync(result2) ? result2.then((data) => freeze(data)) : freeze(result2);
  }
  unwrap() {
    return this._def.innerType;
  }
};
ZodReadonly.create = (type, params) => {
  return new ZodReadonly({
    innerType: type,
    typeName: ZodFirstPartyTypeKind.ZodReadonly,
    ...processCreateParams(params)
  });
};
var late = {
  object: ZodObject.lazycreate
};
var ZodFirstPartyTypeKind;
(function(ZodFirstPartyTypeKind2) {
  ZodFirstPartyTypeKind2["ZodString"] = "ZodString";
  ZodFirstPartyTypeKind2["ZodNumber"] = "ZodNumber";
  ZodFirstPartyTypeKind2["ZodNaN"] = "ZodNaN";
  ZodFirstPartyTypeKind2["ZodBigInt"] = "ZodBigInt";
  ZodFirstPartyTypeKind2["ZodBoolean"] = "ZodBoolean";
  ZodFirstPartyTypeKind2["ZodDate"] = "ZodDate";
  ZodFirstPartyTypeKind2["ZodSymbol"] = "ZodSymbol";
  ZodFirstPartyTypeKind2["ZodUndefined"] = "ZodUndefined";
  ZodFirstPartyTypeKind2["ZodNull"] = "ZodNull";
  ZodFirstPartyTypeKind2["ZodAny"] = "ZodAny";
  ZodFirstPartyTypeKind2["ZodUnknown"] = "ZodUnknown";
  ZodFirstPartyTypeKind2["ZodNever"] = "ZodNever";
  ZodFirstPartyTypeKind2["ZodVoid"] = "ZodVoid";
  ZodFirstPartyTypeKind2["ZodArray"] = "ZodArray";
  ZodFirstPartyTypeKind2["ZodObject"] = "ZodObject";
  ZodFirstPartyTypeKind2["ZodUnion"] = "ZodUnion";
  ZodFirstPartyTypeKind2["ZodDiscriminatedUnion"] = "ZodDiscriminatedUnion";
  ZodFirstPartyTypeKind2["ZodIntersection"] = "ZodIntersection";
  ZodFirstPartyTypeKind2["ZodTuple"] = "ZodTuple";
  ZodFirstPartyTypeKind2["ZodRecord"] = "ZodRecord";
  ZodFirstPartyTypeKind2["ZodMap"] = "ZodMap";
  ZodFirstPartyTypeKind2["ZodSet"] = "ZodSet";
  ZodFirstPartyTypeKind2["ZodFunction"] = "ZodFunction";
  ZodFirstPartyTypeKind2["ZodLazy"] = "ZodLazy";
  ZodFirstPartyTypeKind2["ZodLiteral"] = "ZodLiteral";
  ZodFirstPartyTypeKind2["ZodEnum"] = "ZodEnum";
  ZodFirstPartyTypeKind2["ZodEffects"] = "ZodEffects";
  ZodFirstPartyTypeKind2["ZodNativeEnum"] = "ZodNativeEnum";
  ZodFirstPartyTypeKind2["ZodOptional"] = "ZodOptional";
  ZodFirstPartyTypeKind2["ZodNullable"] = "ZodNullable";
  ZodFirstPartyTypeKind2["ZodDefault"] = "ZodDefault";
  ZodFirstPartyTypeKind2["ZodCatch"] = "ZodCatch";
  ZodFirstPartyTypeKind2["ZodPromise"] = "ZodPromise";
  ZodFirstPartyTypeKind2["ZodBranded"] = "ZodBranded";
  ZodFirstPartyTypeKind2["ZodPipeline"] = "ZodPipeline";
  ZodFirstPartyTypeKind2["ZodReadonly"] = "ZodReadonly";
})(ZodFirstPartyTypeKind || (ZodFirstPartyTypeKind = {}));
var stringType = ZodString.create;
var numberType = ZodNumber.create;
var nanType = ZodNaN.create;
var bigIntType = ZodBigInt.create;
var booleanType = ZodBoolean.create;
var dateType = ZodDate.create;
var symbolType = ZodSymbol.create;
var undefinedType = ZodUndefined.create;
var nullType = ZodNull.create;
var anyType = ZodAny.create;
var unknownType = ZodUnknown.create;
var neverType = ZodNever.create;
var voidType = ZodVoid.create;
var arrayType = ZodArray.create;
var objectType = ZodObject.create;
var strictObjectType = ZodObject.strictCreate;
var unionType = ZodUnion.create;
var discriminatedUnionType = ZodDiscriminatedUnion.create;
var intersectionType = ZodIntersection.create;
var tupleType = ZodTuple.create;
var recordType = ZodRecord.create;
var mapType = ZodMap.create;
var setType = ZodSet.create;
var functionType = ZodFunction.create;
var lazyType = ZodLazy.create;
var literalType = ZodLiteral.create;
var enumType = ZodEnum.create;
var nativeEnumType = ZodNativeEnum.create;
var promiseType = ZodPromise.create;
var effectsType = ZodEffects.create;
var optionalType = ZodOptional.create;
var nullableType = ZodNullable.create;
var preprocessType = ZodEffects.createWithPreprocess;
var pipelineType = ZodPipeline.create;

// node_modules/@anthropic-ai/mcpb/dist/schemas/0.1.js
var MANIFEST_VERSION = "0.1";
var McpServerConfigSchema = strictObjectType({
  command: stringType(),
  args: arrayType(stringType()).optional(),
  env: recordType(stringType(), stringType()).optional()
});
var McpbManifestAuthorSchema = strictObjectType({
  name: stringType(),
  email: stringType().email().optional(),
  url: stringType().url().optional()
});
var McpbManifestRepositorySchema = strictObjectType({
  type: stringType(),
  url: stringType().url()
});
var McpbManifestPlatformOverrideSchema = McpServerConfigSchema.partial();
var McpbManifestMcpConfigSchema = McpServerConfigSchema.extend({
  platform_overrides: recordType(stringType(), McpbManifestPlatformOverrideSchema).optional()
});
var McpbManifestServerSchema = strictObjectType({
  type: enumType(["python", "node", "binary"]),
  entry_point: stringType(),
  mcp_config: McpbManifestMcpConfigSchema
});
var McpbManifestCompatibilitySchema = strictObjectType({
  claude_desktop: stringType().optional(),
  platforms: arrayType(enumType(["darwin", "win32", "linux"])).optional(),
  runtimes: strictObjectType({
    python: stringType().optional(),
    node: stringType().optional()
  }).optional()
});
var McpbManifestToolSchema = strictObjectType({
  name: stringType(),
  description: stringType().optional()
});
var McpbManifestPromptSchema = strictObjectType({
  name: stringType(),
  description: stringType().optional(),
  arguments: arrayType(stringType()).optional(),
  text: stringType()
});
var McpbUserConfigurationOptionSchema = strictObjectType({
  type: enumType(["string", "number", "boolean", "directory", "file"]),
  title: stringType(),
  description: stringType(),
  required: booleanType().optional(),
  default: unionType([stringType(), numberType(), booleanType(), arrayType(stringType())]).optional(),
  multiple: booleanType().optional(),
  sensitive: booleanType().optional(),
  min: numberType().optional(),
  max: numberType().optional()
});
var McpbManifestSchema = strictObjectType({
  $schema: stringType().optional(),
  dxt_version: literalType(MANIFEST_VERSION).optional().describe("@deprecated Use manifest_version instead"),
  manifest_version: literalType(MANIFEST_VERSION).optional(),
  name: stringType(),
  display_name: stringType().optional(),
  version: stringType(),
  description: stringType(),
  long_description: stringType().optional(),
  author: McpbManifestAuthorSchema,
  repository: McpbManifestRepositorySchema.optional(),
  homepage: stringType().url().optional(),
  documentation: stringType().url().optional(),
  support: stringType().url().optional(),
  icon: stringType().optional(),
  screenshots: arrayType(stringType()).optional(),
  server: McpbManifestServerSchema,
  tools: arrayType(McpbManifestToolSchema).optional(),
  tools_generated: booleanType().optional(),
  prompts: arrayType(McpbManifestPromptSchema).optional(),
  prompts_generated: booleanType().optional(),
  keywords: arrayType(stringType()).optional(),
  license: stringType().optional(),
  compatibility: McpbManifestCompatibilitySchema.optional(),
  user_config: recordType(stringType(), McpbUserConfigurationOptionSchema).optional()
}).refine((data) => !!(data.dxt_version || data.manifest_version), {
  message: "Either 'dxt_version' (deprecated) or 'manifest_version' must be provided"
});

// node_modules/@anthropic-ai/mcpb/dist/schemas/0.2.js
var MANIFEST_VERSION2 = "0.2";
var McpServerConfigSchema2 = strictObjectType({
  command: stringType(),
  args: arrayType(stringType()).optional(),
  env: recordType(stringType(), stringType()).optional()
});
var McpbManifestAuthorSchema2 = strictObjectType({
  name: stringType(),
  email: stringType().email().optional(),
  url: stringType().url().optional()
});
var McpbManifestRepositorySchema2 = strictObjectType({
  type: stringType(),
  url: stringType().url()
});
var McpbManifestPlatformOverrideSchema2 = McpServerConfigSchema2.partial();
var McpbManifestMcpConfigSchema2 = McpServerConfigSchema2.extend({
  platform_overrides: recordType(stringType(), McpbManifestPlatformOverrideSchema2).optional()
});
var McpbManifestServerSchema2 = strictObjectType({
  type: enumType(["python", "node", "binary"]),
  entry_point: stringType(),
  mcp_config: McpbManifestMcpConfigSchema2
});
var McpbManifestCompatibilitySchema2 = strictObjectType({
  claude_desktop: stringType().optional(),
  platforms: arrayType(enumType(["darwin", "win32", "linux"])).optional(),
  runtimes: strictObjectType({
    python: stringType().optional(),
    node: stringType().optional()
  }).optional()
});
var McpbManifestToolSchema2 = strictObjectType({
  name: stringType(),
  description: stringType().optional()
});
var McpbManifestPromptSchema2 = strictObjectType({
  name: stringType(),
  description: stringType().optional(),
  arguments: arrayType(stringType()).optional(),
  text: stringType()
});
var McpbUserConfigurationOptionSchema2 = strictObjectType({
  type: enumType(["string", "number", "boolean", "directory", "file"]),
  title: stringType(),
  description: stringType(),
  required: booleanType().optional(),
  default: unionType([stringType(), numberType(), booleanType(), arrayType(stringType())]).optional(),
  multiple: booleanType().optional(),
  sensitive: booleanType().optional(),
  min: numberType().optional(),
  max: numberType().optional()
});
var McpbManifestSchema2 = strictObjectType({
  $schema: stringType().optional(),
  dxt_version: literalType(MANIFEST_VERSION2).optional().describe("@deprecated Use manifest_version instead"),
  manifest_version: literalType(MANIFEST_VERSION2).optional(),
  name: stringType(),
  display_name: stringType().optional(),
  version: stringType(),
  description: stringType(),
  long_description: stringType().optional(),
  author: McpbManifestAuthorSchema2,
  repository: McpbManifestRepositorySchema2.optional(),
  homepage: stringType().url().optional(),
  documentation: stringType().url().optional(),
  support: stringType().url().optional(),
  icon: stringType().optional(),
  screenshots: arrayType(stringType()).optional(),
  server: McpbManifestServerSchema2,
  tools: arrayType(McpbManifestToolSchema2).optional(),
  tools_generated: booleanType().optional(),
  prompts: arrayType(McpbManifestPromptSchema2).optional(),
  prompts_generated: booleanType().optional(),
  keywords: arrayType(stringType()).optional(),
  license: stringType().optional(),
  privacy_policies: arrayType(stringType().url()).optional(),
  compatibility: McpbManifestCompatibilitySchema2.optional(),
  user_config: recordType(stringType(), McpbUserConfigurationOptionSchema2).optional()
}).refine((data) => !!(data.dxt_version || data.manifest_version), {
  message: "Either 'dxt_version' (deprecated) or 'manifest_version' must be provided"
});

// node_modules/@anthropic-ai/mcpb/dist/schemas/0.3.js
var MANIFEST_VERSION3 = "0.3";
var LOCALE_PLACEHOLDER_REGEX = /\$\{locale\}/i;
var BCP47_REGEX = /^[A-Za-z0-9]{2,8}(?:-[A-Za-z0-9]{1,8})*$/;
var ICON_SIZE_REGEX = /^\d+x\d+$/;
var McpServerConfigSchema3 = strictObjectType({
  command: stringType(),
  args: arrayType(stringType()).optional(),
  env: recordType(stringType(), stringType()).optional()
});
var McpbManifestAuthorSchema3 = strictObjectType({
  name: stringType(),
  email: stringType().email().optional(),
  url: stringType().url().optional()
});
var McpbManifestRepositorySchema3 = strictObjectType({
  type: stringType(),
  url: stringType().url()
});
var McpbManifestPlatformOverrideSchema3 = McpServerConfigSchema3.partial();
var McpbManifestMcpConfigSchema3 = McpServerConfigSchema3.extend({
  platform_overrides: recordType(stringType(), McpbManifestPlatformOverrideSchema3).optional()
});
var McpbManifestServerSchema3 = strictObjectType({
  type: enumType(["python", "node", "binary"]),
  entry_point: stringType(),
  mcp_config: McpbManifestMcpConfigSchema3
});
var McpbManifestCompatibilitySchema3 = strictObjectType({
  claude_desktop: stringType().optional(),
  platforms: arrayType(enumType(["darwin", "win32", "linux"])).optional(),
  runtimes: strictObjectType({
    python: stringType().optional(),
    node: stringType().optional()
  }).optional()
});
var McpbManifestToolSchema3 = strictObjectType({
  name: stringType(),
  description: stringType().optional()
});
var McpbManifestPromptSchema3 = strictObjectType({
  name: stringType(),
  description: stringType().optional(),
  arguments: arrayType(stringType()).optional(),
  text: stringType()
});
var McpbUserConfigurationOptionSchema3 = strictObjectType({
  type: enumType(["string", "number", "boolean", "directory", "file"]),
  title: stringType(),
  description: stringType(),
  required: booleanType().optional(),
  default: unionType([stringType(), numberType(), booleanType(), arrayType(stringType())]).optional(),
  multiple: booleanType().optional(),
  sensitive: booleanType().optional(),
  min: numberType().optional(),
  max: numberType().optional()
});
var McpbManifestLocalizationSchema = strictObjectType({
  resources: stringType().regex(LOCALE_PLACEHOLDER_REGEX, 'resources must include a "${locale}" placeholder'),
  default_locale: stringType().regex(BCP47_REGEX, "default_locale must be a valid BCP 47 locale identifier")
});
var McpbManifestIconSchema = strictObjectType({
  src: stringType(),
  size: stringType().regex(ICON_SIZE_REGEX, 'size must be in the format "WIDTHxHEIGHT" (e.g., "16x16")'),
  theme: stringType().min(1, "theme cannot be empty when provided").optional()
});
var McpbManifestSchema3 = strictObjectType({
  $schema: stringType().optional(),
  dxt_version: literalType(MANIFEST_VERSION3).optional().describe("@deprecated Use manifest_version instead"),
  manifest_version: literalType(MANIFEST_VERSION3).optional(),
  name: stringType(),
  display_name: stringType().optional(),
  version: stringType(),
  description: stringType(),
  long_description: stringType().optional(),
  author: McpbManifestAuthorSchema3,
  repository: McpbManifestRepositorySchema3.optional(),
  homepage: stringType().url().optional(),
  documentation: stringType().url().optional(),
  support: stringType().url().optional(),
  icon: stringType().optional(),
  icons: arrayType(McpbManifestIconSchema).optional(),
  screenshots: arrayType(stringType()).optional(),
  localization: McpbManifestLocalizationSchema.optional(),
  server: McpbManifestServerSchema3,
  tools: arrayType(McpbManifestToolSchema3).optional(),
  tools_generated: booleanType().optional(),
  prompts: arrayType(McpbManifestPromptSchema3).optional(),
  prompts_generated: booleanType().optional(),
  keywords: arrayType(stringType()).optional(),
  license: stringType().optional(),
  privacy_policies: arrayType(stringType().url()).optional(),
  compatibility: McpbManifestCompatibilitySchema3.optional(),
  user_config: recordType(stringType(), McpbUserConfigurationOptionSchema3).optional(),
  _meta: recordType(stringType(), recordType(stringType(), anyType())).optional()
}).refine((data) => !!(data.dxt_version || data.manifest_version), {
  message: "Either 'dxt_version' (deprecated) or 'manifest_version' must be provided"
});

// node_modules/@anthropic-ai/mcpb/dist/schemas/0.4.js
var MANIFEST_VERSION4 = "0.4";
var LOCALE_PLACEHOLDER_REGEX2 = /\$\{locale\}/i;
var BCP47_REGEX2 = /^[A-Za-z0-9]{2,8}(?:-[A-Za-z0-9]{1,8})*$/;
var ICON_SIZE_REGEX2 = /^\d+x\d+$/;
var McpServerConfigSchema4 = strictObjectType({
  command: stringType(),
  args: arrayType(stringType()).optional(),
  env: recordType(stringType(), stringType()).optional()
});
var McpbManifestAuthorSchema4 = strictObjectType({
  name: stringType(),
  email: stringType().email().optional(),
  url: stringType().url().optional()
});
var McpbManifestRepositorySchema4 = strictObjectType({
  type: stringType(),
  url: stringType().url()
});
var McpbManifestPlatformOverrideSchema4 = McpServerConfigSchema4.partial();
var McpbManifestMcpConfigSchema4 = McpServerConfigSchema4.extend({
  platform_overrides: recordType(stringType(), McpbManifestPlatformOverrideSchema4).optional()
});
var McpbManifestServerSchema4 = strictObjectType({
  type: enumType(["python", "node", "binary", "uv"]),
  entry_point: stringType(),
  mcp_config: McpbManifestMcpConfigSchema4
});
var McpbManifestCompatibilitySchema4 = strictObjectType({
  claude_desktop: stringType().optional(),
  platforms: arrayType(enumType(["darwin", "win32", "linux"])).optional(),
  runtimes: strictObjectType({
    python: stringType().optional(),
    node: stringType().optional()
  }).optional()
});
var McpbManifestToolSchema4 = strictObjectType({
  name: stringType(),
  description: stringType().optional()
});
var McpbManifestPromptSchema4 = strictObjectType({
  name: stringType(),
  description: stringType().optional(),
  arguments: arrayType(stringType()).optional(),
  text: stringType()
});
var McpbUserConfigurationOptionSchema4 = strictObjectType({
  type: enumType(["string", "number", "boolean", "directory", "file"]),
  title: stringType(),
  description: stringType(),
  required: booleanType().optional(),
  default: unionType([stringType(), numberType(), booleanType(), arrayType(stringType())]).optional(),
  multiple: booleanType().optional(),
  sensitive: booleanType().optional(),
  min: numberType().optional(),
  max: numberType().optional()
});
var McpbManifestLocalizationSchema2 = strictObjectType({
  resources: stringType().regex(LOCALE_PLACEHOLDER_REGEX2, 'resources must include a "${locale}" placeholder'),
  default_locale: stringType().regex(BCP47_REGEX2, "default_locale must be a valid BCP 47 locale identifier")
});
var McpbManifestIconSchema2 = strictObjectType({
  src: stringType(),
  size: stringType().regex(ICON_SIZE_REGEX2, 'size must be in the format "WIDTHxHEIGHT" (e.g., "16x16")'),
  theme: stringType().min(1, "theme cannot be empty when provided").optional()
});
var McpbManifestSchema4 = strictObjectType({
  $schema: stringType().optional(),
  dxt_version: literalType(MANIFEST_VERSION4).optional().describe("@deprecated Use manifest_version instead"),
  manifest_version: literalType(MANIFEST_VERSION4).optional(),
  name: stringType(),
  display_name: stringType().optional(),
  version: stringType(),
  description: stringType(),
  long_description: stringType().optional(),
  author: McpbManifestAuthorSchema4,
  repository: McpbManifestRepositorySchema4.optional(),
  homepage: stringType().url().optional(),
  documentation: stringType().url().optional(),
  support: stringType().url().optional(),
  icon: stringType().optional(),
  icons: arrayType(McpbManifestIconSchema2).optional(),
  screenshots: arrayType(stringType()).optional(),
  localization: McpbManifestLocalizationSchema2.optional(),
  server: McpbManifestServerSchema4,
  tools: arrayType(McpbManifestToolSchema4).optional(),
  tools_generated: booleanType().optional(),
  prompts: arrayType(McpbManifestPromptSchema4).optional(),
  prompts_generated: booleanType().optional(),
  keywords: arrayType(stringType()).optional(),
  license: stringType().optional(),
  privacy_policies: arrayType(stringType().url()).optional(),
  compatibility: McpbManifestCompatibilitySchema4.optional(),
  user_config: recordType(stringType(), McpbUserConfigurationOptionSchema4).optional(),
  _meta: recordType(stringType(), recordType(stringType(), anyType())).optional()
}).refine((data) => !!(data.dxt_version || data.manifest_version), {
  message: "Either 'dxt_version' (deprecated) or 'manifest_version' must be provided"
});

// node_modules/@anthropic-ai/mcpb/dist/schemas/any.js
var McpbManifestSchema5 = unionType([
  McpbManifestSchema,
  McpbManifestSchema2,
  McpbManifestSchema3,
  McpbManifestSchema4
]);

// node_modules/@anthropic-ai/mcpb/dist/schemas/index.js
var VERSIONED_MANIFEST_SCHEMAS = {
  "0.1": McpbManifestSchema,
  "0.2": McpbManifestSchema2,
  "0.3": McpbManifestSchema3,
  "0.4": McpbManifestSchema4
};

// src/bundle.js
var maxBytes = 512 * 1024 * 1024;
var maxManifest = 1024 * 1024;
var targets = ["linux", "darwin", "win32"];
var Problem = class extends Error {
};
var requireThat = (ok, message2) => {
  if (!ok) throw new Problem(message2);
};
function portablePath(name) {
  return name.length <= 4096 && name.split("/").every((part) => part && part !== "." && part !== ".." && !/[\x00-\x1f\\:<>"|?*]/.test(part) && !/[. ]$/.test(part) && !/^(?:aux|con|prn|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part));
}
async function readArchive(file, root, add) {
  const zip = await (0, import_yauzl.openPromise)(file, { autoClose: false, strictFileNames: true });
  try {
    for await (const item of zip.eachEntry()) {
      const dir = item.fileName.endsWith("/");
      const name = dir ? item.fileName.slice(0, -1) : item.fileName;
      const mode = item.externalFileAttributes >>> 16;
      const type = mode & 61440;
      requireThat(!type || type === (dir ? 16384 : 32768), "Remove links and special files from the ZIP.");
      requireThat(!item.isEncrypted() && [0, 8].includes(item.compressionMethod), "Use unencrypted ZIP entries with store or deflate.");
      add(name, item.uncompressedSize, mode, dir);
      if (dir) continue;
      const path = (0, import_node_path.resolve)(root, name);
      requireThat(path.startsWith(root + import_node_path.sep), "Archive path exceeds bundle root.");
      await (0, import_promises.mkdir)((0, import_node_path.dirname)(path), { recursive: true });
      const stream = await zip.openReadStreamPromise(item);
      let crc = 0;
      await (0, import_promises2.pipeline)(stream, async function* verify(input) {
        for await (const chunk of input) {
          crc = (0, import_node_zlib.crc32)(chunk, crc);
          yield chunk;
        }
      }, (0, import_node_fs.createWriteStream)(path, { flags: "wx", mode: 384 | mode & 64 }));
      requireThat(crc === item.crc32, "Damaged ZIP entry. Rebuild the bundle.");
    }
  } finally {
    zip.close();
  }
}
async function indexDirectory(root, add, prefix = "") {
  for (const item of await (0, import_promises.readdir)((0, import_node_path.join)(root, prefix), { withFileTypes: true })) {
    const name = prefix + item.name;
    requireThat(item.isDirectory() || item.isFile(), "Remove symlinks and special files from the bundle.");
    const stat = await (0, import_promises.lstat)((0, import_node_path.join)(root, name));
    add(name, stat.size, stat.mode, item.isDirectory());
    if (item.isDirectory()) await indexDirectory(root, add, name + "/");
  }
}
async function openBundle(input) {
  const entries = /* @__PURE__ */ new Map();
  const folded = /* @__PURE__ */ new Set();
  let size = 0;
  function add(name, bytes, mode, dir) {
    requireThat(portablePath(name), "Invalid or nonportable path in bundle. Check for reserved Windows names or characters, separators and relative segments.");
    requireThat(!folded.has(name.toLowerCase()), "Duplicate or case-colliding paths in bundle.");
    folded.add(name.toLowerCase());
    size += bytes;
    requireThat(folded.size <= 3e4 && size <= maxBytes, "Bundle exceeds 30,000 entries or 512 MiB expanded.");
    if (name === "manifest.json") requireThat(bytes <= maxManifest, "Manifest exceeds 1 MiB.");
    if (!dir) entries.set(name, mode);
  }
  let temporary;
  const dispose = async () => {
    if (temporary) await (0, import_promises.rm)(temporary, { recursive: true, force: true, maxRetries: 3 });
  };
  try {
    const file = (0, import_node_path.resolve)(input);
    const info = await (0, import_promises.lstat)(file);
    let root = file;
    if (info.isFile()) {
      requireThat(info.size <= maxBytes, "Archive exceeds 512 MiB.");
      root = temporary = await (0, import_promises.mkdtemp)((0, import_node_path.join)((0, import_node_os.tmpdir)(), "mcp-compat-"));
      await readArchive(file, root, add);
    } else {
      requireThat(info.isDirectory(), "Use a regular file or directory.");
      await indexDirectory(root, add);
    }
    requireThat(entries.has("manifest.json"), "Expected manifest.json at the bundle root.");
    let raw;
    try {
      raw = JSON.parse(await (0, import_promises.readFile)((0, import_node_path.join)(root, "manifest.json"), "utf8"));
    } catch {
      throw new Problem("manifest.json is not valid JSON.");
    }
    const version = raw?.manifest_version ?? raw?.dxt_version;
    requireThat(
      typeof version === "string" && Object.hasOwn(VERSIONED_MANIFEST_SCHEMAS, version),
      "Set manifest_version to 0.1, 0.2, 0.3 or 0.4."
    );
    const parsed = VERSIONED_MANIFEST_SCHEMAS[version].safeParse(raw);
    if (!parsed.success) {
      const fields = parsed.error.issues.slice(0, 4).map((issue) => (issue.path.join(".") || "manifest") + " (" + issue.code + ")");
      throw new Problem("Invalid manifest fields: " + fields.join(", "));
    }
    return { root, entries, manifest: parsed.data, version, archive: Boolean(temporary), dispose };
  } catch (error) {
    await dispose();
    if (error instanceof Problem) throw error;
    throw new Problem(error.code === "ENOENT" ? "Bundle path does not exist." : "Cannot read bundle. Check access, ZIP structure and entry paths.");
  }
}
function launchConfig(server, platform) {
  const base = server.mcp_config;
  const override = base.platform_overrides?.[platform] ?? {};
  return {
    command: override.command ?? base.command,
    args: override.args ?? base.args ?? [],
    env: override.env ?? base.env ?? {}
  };
}
function launchPaths(server, platform) {
  const { command, args } = launchConfig(server, platform);
  const expand = (value) => value.replaceAll("${/}", "/").replaceAll("${pathSeparator}", "/");
  return { command: expand(command), args: args.map(expand) };
}
function checkFiles(bundle) {
  const { manifest, entries } = bundle;
  const { server } = manifest;
  const platforms = manifest.compatibility?.platforms ?? targets;
  const warnings = [];
  const errors = [];
  const permissions = /* @__PURE__ */ new Map();
  function inspect(path, label2, executable) {
    path = path.replace(/^\$\{__dirname\}[\\/]/, "").replaceAll("\\", "/").replace(/\/{2,}/g, "/").replace(/(^|\/)(?:\.\/)+/g, "$1");
    if (!portablePath(path) || !entries.has(path)) {
      errors.push(`${label2}: missing file "${path}". Check spelling, case and pack exclusions.`);
    } else if (executable && (bundle.archive || process.platform !== "win32") && !(entries.get(path) & 64)) {
      const issue = `${label2}: "${path}" lacks the Unix owner execute bit. Pack with executable permissions.`;
      errors.push(issue);
      const bits = entries.get(path) & 4095;
      const octal2 = (mode) => mode.toString(8).padStart(4, "0");
      if (entries.get(path)) permissions.set(issue, { path, actual: octal2(bits), suggested: octal2(bits | 64) });
    }
  }
  inspect(server.entry_point, "server.entry_point", false);
  for (const key of Object.keys(server.mcp_config.platform_overrides ?? {})) {
    if (!targets.includes(key)) warnings.push(`Unknown platform override "${key}". Use win32, darwin or linux.`);
  }
  for (const platform of platforms) {
    const { command, args } = launchPaths(server, platform);
    if (!command.trim()) errors.push(`${platform}: empty launch command.`);
    const local = /^\$\{__dirname\}[\\/]/;
    if (local.test(command) || /^\.?[\\/]/.test(command) || /^[A-Za-z]:/.test(command) || command.includes("/") || command.includes("\\") || entries.has(command)) {
      inspect(command, platform + " command", platform !== "win32");
    }
    const script = args[0];
    if ((command === "node" || command === "node.exe") && script && !script.includes("${") && !/^(?:-|[\\/]|[A-Za-z]:)/.test(script) && /\.[cm]?js$/i.test(script)) {
      inspect(import_node_path.posix.normalize(script.replaceAll("\\", "/")), platform + " script", false);
    }
    for (const arg of args) {
      const path = arg.replace(local, "").replaceAll("\\", "/");
      if (local.test(arg) && !path.includes("${") && !path.endsWith("/") && !entries.has(path) && !Array.from(entries.keys()).some((key) => key.startsWith(path + "/"))) {
        inspect(arg, platform + " argument", false);
      }
    }
  }
  if (!bundle.archive && process.platform === "win32" && platforms.some((os) => os !== "win32")) {
    warnings.push("Check the packed archive to verify Unix permissions on Windows.");
  }
  return { errors: [...new Set(errors)], warnings, platforms, permissions };
}

// src/repair.js
var import_node_fs2 = require("node:fs");
var import_promises4 = require("node:fs/promises");
var import_node_path3 = require("node:path");
var import_node_crypto = require("node:crypto");

// src/binary.js
var import_promises3 = require("node:fs/promises");
var import_node_path2 = require("node:path");
var cpu = { 7: "ia32", 12: "arm", 16777223: "x64", 16777228: "arm64" };
var elf = { 3: "ia32", 40: "arm", 62: "x64", 183: "arm64" };
var pe = { 332: "ia32", 452: "arm", 34404: "x64", 43620: "arm64" };
var architectures = ["x64", "arm64", "ia32", "arm", "riscv64"];
function riscvArch(buf) {
  if (buf[4] === 2) return "riscv64";
  if (buf[4] !== 1 || buf.length < 40) return "unknown";
  const flags = buf[5] === 1 ? buf.readUInt32LE(36) : buf.readUInt32BE(36);
  return flags & 32 ? "riscv64" : "riscv32";
}
function identify(buf) {
  if (buf.length < 20) return;
  const magic = buf.readUInt32BE();
  if (magic === 2135247942 && [1, 2].includes(buf[5])) {
    const id = buf[5] === 1 ? buf.readUInt16LE(18) : buf.readUInt16BE(18);
    const arch = id === 243 ? riscvArch(buf) : elf[id];
    return { format: "ELF", os: "linux", arch: [arch || "unknown"] };
  }
  if (buf.readUInt16LE() === 23117 && buf.length >= 64) {
    const offset = buf.readUInt32LE(60);
    if (offset + 6 <= buf.length && buf.readUInt32LE(offset) === 17744) {
      return { format: "PE", os: "win32", arch: [pe[buf.readUInt16LE(offset + 4)] || "unknown"] };
    }
  }
  if ([4277009102, 4277009103, 3472551422, 3489328638].includes(magic)) {
    const id = magic >= 4277009102 ? buf.readUInt32BE(4) : buf.readUInt32LE(4);
    return { format: "Mach-O", os: "darwin", arch: [cpu[id] || "unknown"] };
  }
  if ([3405691582, 3405691583, 3199925962, 3216703178].includes(magic)) {
    const read = magic >= 3405691582 ? (i) => buf.readUInt32BE(i) : (i) => buf.readUInt32LE(i);
    const stride = [3405691583, 3216703178].includes(magic) ? 32 : 20;
    const count2 = read(4);
    if (!count2 || count2 > 64 || 8 + stride * count2 > buf.length) return;
    const arch = Array.from({ length: count2 }, (_, i) => cpu[read(8 + i * stride)] || "unknown");
    if (arch.some((a) => a !== "unknown")) return { format: "Mach-O", os: "darwin", arch: [...new Set(arch)] };
  }
}
async function readHeader(path) {
  const handle = await (0, import_promises3.open)(path, "r");
  try {
    const buffer = Buffer.alloc(65536);
    const { bytesRead } = await handle.read(buffer);
    return identify(buffer.subarray(0, bytesRead));
  } finally {
    await handle.close();
  }
}
async function inspectLaunchers(bundle, platforms, options2) {
  const headers = /* @__PURE__ */ new Map();
  const findings = [];
  for (const platform of platforms) {
    const command = launchPaths(bundle.manifest.server, platform).command;
    const path = command.replace(/^\$\{__dirname\}[\\/]/, "").replaceAll("\\", "/").replace(/^\.\//, "");
    if (!bundle.entries.has(path)) continue;
    if (!headers.has(path)) headers.set(path, await readHeader((0, import_node_path2.join)(bundle.root, path)));
    const binary = headers.get(path);
    if (!binary) {
      if (bundle.manifest.server.type === "binary" && options2.arch)
        findings.push({ status: "warn", message: `Cannot verify architecture of "${path}". Check its build target.` });
      continue;
    }
    const target = options2.arch ?? (options2.run && platform === process.platform ? process.arch : null);
    const info = `${platform} launcher "${path}" is ${binary.format} ${binary.arch.join("/")}`;
    const otherPlatform = platform !== process.platform;
    let status = "pass", message2 = info;
    if (platform !== binary.os) {
      status = (options2.run || options2.fix) && otherPlatform ? "warn" : "fail";
      message2 += ` for ${binary.os}. The declared OS does not match.`;
    } else if (target && !binary.arch.includes(target)) {
      status = binary.arch.includes("unknown") || options2.run && otherPlatform ? "warn" : "fail";
      message2 += `. Expected native ${target}.`;
    }
    findings.push({ status, message: message2, binary: { path, platform, ...binary } });
  }
  return findings;
}

// src/repair.js
var octal = (mode) => (mode & 4095).toString(8).padStart(4, "0");
var ensure = (value, message2) => {
  if (!value) throw new Problem(message2);
};
async function hash(handle) {
  const h = (0, import_node_crypto.createHash)("sha256");
  for await (const chunk of handle.createReadStream({ start: 0, autoClose: false })) h.update(chunk);
  return h.digest("hex");
}
async function setOwnerExecute(root, path, expected) {
  const base = await (0, import_promises4.realpath)(root), target = (0, import_node_path3.join)(base, path);
  ensure(await (0, import_promises4.realpath)(target) === target, "Refusing an indirect launcher path.");
  const before = await (0, import_promises4.lstat)(target);
  ensure(before.isFile(), "Expected a regular launcher.");
  const handle = await (0, import_promises4.open)(target, import_node_fs2.constants.O_RDONLY | import_node_fs2.constants.O_NOFOLLOW | import_node_fs2.constants.O_NONBLOCK);
  try {
    const info = await handle.stat();
    ensure(info.isFile() && info.nlink === 1 && info.dev === before.dev && info.ino === before.ino && info.uid === process.getuid() && (info.mode & 3666) === 0 && info.mode & 256 && octal(info.mode) === expected, "Refusing a linked, unowned, changed or unsafe launcher.");
    const header = Buffer.alloc(65536);
    const { bytesRead } = await handle.read(header, 0, header.length, 0);
    const binary = identify(header.subarray(0, bytesRead));
    ensure(
      binary?.os === process.platform && binary.arch.includes(process.arch),
      "Only a recognized native launcher for this OS and CPU can be repaired."
    );
    const sha256 = await hash(handle);
    const original = info.mode & 511;
    await handle.chmod(original | 64);
    try {
      const after = await (0, import_promises4.lstat)(target);
      ensure(
        after.dev === info.dev && after.ino === info.ino && after.nlink === 1 && (after.mode & 4095) === (original | 64) && await hash(handle) === sha256,
        "Launcher verification failed."
      );
      return { path, before: octal(original), after: octal(after.mode), sha256 };
    } catch (err) {
      await handle.chmod(original);
      throw err;
    }
  } finally {
    await handle.close();
  }
}
async function fixLauncher(bundle, files, binaries, input) {
  ensure(["linux", "darwin"].includes(process.platform), "Use --fix on the matching macOS or Linux host.");
  const match = binaries.find((b) => b.binary?.platform === process.platform && b.status === "pass")?.binary;
  const candidate = [...files.permissions.values()].find((p) => p.path === match?.path);
  const missing = files.errors.filter((e) => files.permissions.get(e)?.path === match?.path && files.permissions.has(e));
  ensure(
    bundle.manifest.server.type === "binary" && match && match.arch.includes(process.arch) && binaries.every((b) => b.status !== "fail") && missing.length === files.errors.length,
    "Repair requires a compatible native launcher and no unrelated file errors."
  );
  if (!candidate) {
    ensure(!bundle.archive, "Launcher needs no permission change. No copy was created.");
    return;
  }
  const bits = parseInt(candidate.actual, 8);
  ensure((bits & 3666) === 0 && bits & 256, "Refusing unsafe launcher permissions.");
  let created = false;
  const root = bundle.archive ? (0, import_node_path3.resolve)(input + ".fixed") : bundle.root;
  try {
    if (bundle.archive) {
      await (0, import_promises4.mkdir)(root, { mode: 448 });
      created = true;
      for (const name of await (0, import_promises4.readdir)(bundle.root)) {
        await (0, import_promises4.cp)((0, import_node_path3.join)(bundle.root, name), (0, import_node_path3.join)(root, name), { recursive: true, force: false, errorOnExist: true });
      }
      const h = await (0, import_promises4.open)((0, import_node_path3.join)(root, candidate.path), import_node_fs2.constants.O_RDONLY | import_node_fs2.constants.O_NOFOLLOW);
      try {
        await h.chmod(bits);
      } finally {
        await h.close();
      }
    }
    const change = await setOwnerExecute(root, candidate.path, candidate.actual);
    const verified = await openBundle(root);
    const result2 = checkFiles(verified);
    ensure(
      !result2.errors.length && octal(verified.entries.get(candidate.path)) === change.after,
      "Permission recheck failed. Inspect the installation before starting it."
    );
    return { bundle: verified, change: { ...change, copy: created } };
  } catch (err) {
    if (created) await (0, import_promises4.rm)(root, { recursive: true, force: true });
    if (err instanceof Problem) throw err;
    const code = /^[A-Z_]{1,40}$/.test(err.code ?? "") ? " (" + err.code + ")" : "";
    throw new Problem(err.code === "EEXIST" ? "The .fixed directory already exists. Check it directly or choose a new input path." : "Repair failed" + code + ". Check permissions and available disk space.");
  }
}

// src/pack-repair.js
var import_node_fs3 = require("node:fs");
var import_promises5 = require("node:fs/promises");
var import_node_os2 = require("node:os");
var import_node_path4 = require("node:path");
var import_yauzl2 = __toESM(require_yauzl(), 1);
var import_node_crypto2 = require("node:crypto");
var ensure2 = (ok, message2) => {
  if (!ok) throw new Problem(message2);
};
async function digest(path) {
  const hash2 = (0, import_node_crypto2.createHash)("sha256");
  for await (const chunk of (0, import_node_fs3.createReadStream)(path)) hash2.update(chunk);
  return hash2.digest("hex");
}
async function patchMode(file, path, mode) {
  const zip = await (0, import_yauzl2.openPromise)(file, { autoClose: false, strictFileNames: true });
  const unsupported = "Expected an unsigned standard ZIP with Unix modes and no extras on the launcher.";
  let offset;
  try {
    ensure2(!zip.comment, "Signed or commented archive. Repair the installed folder with --fix or use an unsigned build before signing.");
    let cursor = zip.readEntryCursor;
    for await (const e of zip.eachEntry()) {
      if (e.fileName === path) {
        ensure2(offset === void 0 && e.versionMadeBy >>> 8 === 3 && e.externalFileAttributes >>> 16 === mode && e.fileNameRaw.equals(Buffer.from(path)) && e.extraFields.every((field) => field.id === 21589), unsupported);
        offset = cursor;
      }
      cursor += 46 + e.fileNameLength + e.extraFieldLength + e.fileCommentLength;
    }
    ensure2(Number.isSafeInteger(offset) && cursor === zip.fileSize - 22, unsupported);
  } finally {
    zip.close();
  }
  const handle = await (0, import_promises5.open)(file, "r+");
  try {
    const record4 = Buffer.alloc(46 + Buffer.byteLength(path));
    const { bytesRead } = await handle.read(record4, 0, record4.length, offset);
    ensure2(bytesRead === record4.length && record4.readUInt32LE() === 33639248 && record4.readUInt16LE(40) === mode && record4.subarray(46).equals(Buffer.from(path)), unsupported);
    const { bytesWritten } = await handle.write(Buffer.from([record4[40] | 64]), 0, 1, offset + 40);
    ensure2(bytesWritten === 1, "Unable to store owner execute permission.");
  } finally {
    await handle.close();
  }
}
async function fixArchive(bundle, files, binaries, options2) {
  ensure2(bundle.archive, "Use --fix-archive with a packed, unsigned .mcpb file.");
  const candidate = files.permissions.values().next().value;
  const launchers = binaries.filter((b) => b.binary?.path === candidate?.path && b.binary?.os !== "win32");
  ensure2(
    candidate && bundle.manifest.server.type === "binary" && launchers.some((b) => b.status === "pass" && b.binary.arch.some((cpu2) => cpu2 !== "unknown")) && binaries.every((b) => b.status !== "fail") && files.errors.every((e) => files.permissions.get(e)?.path === candidate.path),
    "Expected one missing owner execute permission on a recognized Unix binary with no other errors."
  );
  const mode = bundle.entries.get(candidate.path);
  ensure2((mode & 3666) === 0 && mode & 256, "Refusing unsafe launcher permissions.");
  const temp = await (0, import_promises5.mkdtemp)((0, import_node_path4.join)((0, import_node_os2.tmpdir)(), "mcp-pack-"));
  const stage = (0, import_node_path4.join)(temp, "output.mcpb");
  let verified;
  try {
    await (0, import_promises5.copyFile)(options2.path, stage, import_node_fs3.constants.COPYFILE_EXCL);
    await patchMode(stage, candidate.path, mode);
    verified = await openBundle(stage);
    const result2 = checkFiles(verified);
    const headers = await inspectLaunchers(verified, result2.platforms, options2);
    const sha256 = await digest((0, import_node_path4.join)(bundle.root, candidate.path));
    ensure2(
      !result2.errors.length && headers.every((h) => h.status !== "fail") && verified.entries.get(candidate.path) === (mode | 64) && await digest((0, import_node_path4.join)(verified.root, candidate.path)) === sha256,
      "Rechecking the new archive failed."
    );
    await (0, import_promises5.copyFile)(stage, options2.fixArchive, import_node_fs3.constants.COPYFILE_EXCL);
    return { bundle: verified, change: {
      path: candidate.path,
      before: candidate.actual,
      after: candidate.suggested,
      sha256,
      copy: true,
      archive: true
    } };
  } catch (err) {
    await verified?.dispose();
    if (err instanceof Problem) throw err;
    throw new Problem("Could not create the repaired archive. Use a new file in a writable folder.");
  } finally {
    await (0, import_promises5.rm)(temp, { recursive: true, force: true, maxRetries: 3 });
  }
}

// src/protocol.js
var import_node_child_process = require("node:child_process");
var import_promises7 = require("node:fs/promises");
var import_node_os3 = require("node:os");
var import_node_path5 = require("node:path");

// src/http.js
function headerValue(value) {
  const s = String(value);
  if (/[^\x20-\x7e]/.test(s) || s.trim() !== s || s.startsWith("=?base64?") && s.endsWith("?=")) {
    return "=?base64?" + Buffer.from(s).toString("base64") + "?=";
  }
  return s;
}
function mirroredHeaders(name, schema, args) {
  const headers = { "Mcp-Name": headerValue(name) };
  const seen = /* @__PURE__ */ new Set();
  const invalid = () => {
    throw new Problem("Invalid or oversized x-mcp-header annotation or value.");
  };
  function walk(node, value, reachable, depth) {
    if (!node || typeof node !== "object") return;
    if (depth > 64) invalid();
    if (Object.hasOwn(node, "x-mcp-header")) {
      const suffix = node["x-mcp-header"];
      if (!reachable || !depth || typeof suffix !== "string" || !/^[!#$%&'*+.^_`|~0-9a-z-]+$/i.test(suffix) || seen.has(suffix.toLowerCase()) || !["string", "boolean", "integer"].includes(node.type)) invalid();
      seen.add(suffix.toLowerCase());
      if (value !== void 0) {
        if (node.type === "integer" ? !Number.isSafeInteger(value) : typeof value !== node.type) invalid();
        headers["Mcp-Param-" + suffix] = headerValue(value);
      }
    }
    for (const [k, child] of Object.entries(node)) {
      if (k === "properties" && child && typeof child === "object") {
        for (const [key, field] of Object.entries(child)) {
          const next = value != null && Object.hasOwn(value, key) ? value[key] : void 0;
          walk(field, next, reachable, depth + 1);
        }
      } else if (!["examples", "enum", "default", "const"].includes(k)) walk(child, void 0, false, depth + 1);
    }
  }
  walk(schema, args, true, 0);
  if (Buffer.byteLength(JSON.stringify(headers)) > 8192) invalid();
  return headers;
}
function endpoint(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Problem("Provide a valid HTTP endpoint URL.");
  }
  if (url.username || url.password || url.hash || url.search)
    throw new Problem("Use a plain endpoint URL without credentials, query or fragment.");
  if (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)))
    throw new Problem("Use HTTPS for remote MCP servers. HTTP is only allowed on loopback.");
  return url;
}
function decode(text) {
  try {
    return JSON.parse(text);
  } catch {
    throw new Problem("Invalid JSON from MCP endpoint. Check the /mcp route.");
  }
}
async function message(response, id) {
  const type = response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  const stream = type === "text/event-stream";
  if (type !== "application/json" && !stream) throw new Problem("Expected application/json or text/event-stream.");
  if (!response.body) throw new Problem("Empty HTTP response from MCP endpoint.");
  const decoder = new TextDecoder();
  let data = "", size = 0, trailingCR = false;
  function parseFrame(frame) {
    const event = frame.split("\n").filter((s) => s.startsWith("data:")).map((s) => s.slice(5).trimStart()).join("\n");
    if (!event) return void 0;
    const value = decode(event);
    return value?.id === id && !value.method ? value : void 0;
  }
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > 4194304) throw new Problem("HTTP response exceeds 4 MiB.");
    let text = decoder.decode(chunk, { stream: true });
    if (!stream) {
      data += text;
      continue;
    }
    if (!text) continue;
    if (trailingCR && text.startsWith("\n")) text = text.slice(1);
    trailingCR = text.endsWith("\r");
    data += text.replace(/\r\n?/g, "\n");
    const frames = data.split("\n\n");
    data = frames.pop();
    for (const frame of frames) {
      const value = parseFrame(frame);
      if (value !== void 0) return { reply: value };
    }
  }
  const tail = data + decoder.decode();
  if (stream) {
    const value = parseFrame(tail);
    if (value !== void 0) return { reply: value, missingBlankLine: true };
    throw new Problem("Event stream ended without the matching RPC response.");
  }
  return { reply: decode(tail) };
}
function httpTransport(url, mode, onWarning) {
  let sequence = 0, session, version;
  let warnedAboutFraming = false;
  function headers(method, revision) {
    const h = { "Content-Type": "application/json", Accept: "application/json, text/event-stream" };
    if (method) h["Mcp-Method"] = method;
    if (revision) h["MCP-Protocol-Version"] = revision;
    if (session) h["Mcp-Session-Id"] = session;
    return h;
  }
  async function post(method, params, ms, extra, notification = false) {
    if (ms <= 0) throw new Problem(`Timed out before ${method}. Increase --timeout.`);
    const id = notification ? void 0 : ++sequence;
    const discovering = method === "server/discover";
    const fallback = discovering && mode === "auto";
    const revision = discovering ? params._meta["io.modelcontextprotocol/protocolVersion"] : version;
    const signal = AbortSignal.timeout(ms);
    let response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: { ...headers(method, revision), ...extra },
        redirect: "manual",
        signal,
        body: JSON.stringify({ jsonrpc: "2.0", id, method, params })
      });
      if (fallback && [400, 404, 405, 406, 415, 422, 501].includes(response.status)) return null;
      if (!response.ok) throw new Problem(`HTTP ${response.status} on ${method}. Check the endpoint and its access requirements.`);
      if (notification) {
        if (response.status !== 202) throw new Problem("Expected HTTP 202 for notifications/initialized.");
        return;
      }
      const { reply, missingBlankLine } = await message(response, id);
      if (reply?.jsonrpc !== "2.0" || reply.id !== id || Object.hasOwn(reply, "error") === Object.hasOwn(reply, "result") || reply.error !== void 0 && !Number.isInteger(reply.error?.code))
        throw new Problem("Malformed HTTP JSON-RPC response or mismatched request ID.");
      if (missingBlankLine && !warnedAboutFraming) {
        warnedAboutFraming = true;
        onWarning("Recovered an SSE response missing its final blank line. End each event with a blank line so other clients receive it.");
      }
      if (method === "initialize" && reply.result) {
        session = response.headers.get("mcp-session-id");
        version = reply.result.protocolVersion;
      }
      if (discovering && reply.result) version = revision;
      return reply;
    } catch (error) {
      if (error instanceof Problem) throw error;
      if (signal.aborted && fallback) return null;
      throw new Problem(signal.aborted ? `Timed out waiting for ${method}. Increase --timeout.` : "Could not reach the MCP endpoint. Check its address and TLS configuration.");
    } finally {
      await response?.body?.cancel().catch(() => {
      });
    }
  }
  return {
    request: post,
    send: ({ method }, ms) => post(method, void 0, ms, void 0, true),
    async close() {
      if (!session) return;
      try {
        const response = await fetch(url, {
          method: "DELETE",
          redirect: "manual",
          headers: headers(null, version),
          signal: AbortSignal.timeout(750)
        });
        await response.body?.cancel();
      } catch {
      }
    }
  };
}

// src/contracts.js
var import_node_crypto3 = require("node:crypto");
var import_promises6 = require("node:fs/promises");
var limit = 8 * 1024 * 1024;
var maxDepth = 32;
var record = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
var own = (v, key) => Object.hasOwn(v, key);
var unique = (items) => [...new Set(items)].sort();
var typeList = (type) => unique([].concat(type).filter((t) => typeof t === "string"));
var sizeBounds = ["minLength", "maxLength", "minItems", "maxItems", "minProperties", "maxProperties"];
var numericBounds = [
  ["minimum", "exclusiveMinimum"],
  ["maximum", "exclusiveMaximum"]
];
var hashChoice = (text) => (0, import_node_crypto3.createHash)("sha256").update(text).digest("hex");
var legacyChoices = /* @__PURE__ */ Symbol("legacyChoices");
function sortKeys(_, value) {
  if (!record(value)) return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]]));
}
function shape(schema, depth = 0) {
  if (!record(schema) || depth > maxDepth) return { opaque: true };
  const node = {};
  if (schema.type) node.types = typeList(schema.type);
  if (Array.isArray(schema.required)) node.required = unique(schema.required.filter((t) => typeof t === "string"));
  if (record(schema.properties)) node.properties = Object.fromEntries(
    Object.keys(schema.properties).sort().map((k) => [k, shape(schema.properties[k], depth + 1)])
  );
  if (schema.items) node.items = shape(schema.items, depth + 1);
  if (schema.additionalProperties === false) node.closed = true;
  if (record(schema.additionalProperties) && schema.additionalProperties.type) {
    const types2 = typeList(schema.additionalProperties.type);
    if (types2.length) node.valueTypes = types2;
  }
  if (schema.uniqueItems === true) node.uniqueItems = true;
  const choices = own(schema, "const") ? [schema.const] : schema.enum;
  if (Array.isArray(choices)) node.choices = unique(choices.map((value) => {
    const raw = JSON.stringify(value);
    if (value === null || typeof value !== "object") return hashChoice(raw);
    const sorted = JSON.stringify(value, sortKeys);
    if (raw !== sorted) (node[legacyChoices] ??= /* @__PURE__ */ new Set()).add(hashChoice(raw));
    return hashChoice(sorted);
  }));
  for (const key of [...numericBounds.flat(), ...sizeBounds]) {
    if (Number.isFinite(schema[key])) node[key] = schema[key];
  }
  if (schema.items === false && (!node.types || node.types.includes("array"))) {
    if (schema.prefixItems?.length) node.opaque = true;
    else node.maxItems = 0;
  }
  if (["$ref", "oneOf", "allOf", "anyOf", "not", "pattern", "if"].some((k) => own(schema, k))) node.opaque = true;
  return node;
}
function snapshot(contracts, protocol) {
  const tools = [...contracts].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
  const text = JSON.stringify({ format: "mcp-compat/1", protocol, tools: Object.fromEntries(tools) }, null, 2) + "\n";
  if (Buffer.byteLength(text) > limit) throw new Problem("Tool snapshot exceeds 8 MiB.");
  return text;
}
function valid(s, depth = 0) {
  if (!record(s)) return false;
  if (depth > maxDepth) return s.opaque === true && Object.keys(s).length === 1;
  for (const key of ["types", "valueTypes", "required", "choices"]) {
    if (own(s, key) && (!Array.isArray(s[key]) || s[key].some((i) => typeof i !== "string"))) return false;
  }
  return (!own(s, "items") || valid(s.items, depth + 1)) && (!own(s, "properties") || record(s.properties) && Object.values(s.properties).every((v) => valid(v, depth + 1)));
}
async function readBaseline(file) {
  try {
    const handle = await (0, import_promises6.open)(file, "r");
    try {
      const stat = await handle.stat();
      if (!stat.isFile() || stat.size > limit) throw new Error();
      const data = JSON.parse(await handle.readFile("utf8"));
      if (data?.format !== "mcp-compat/1" || !record(data.tools) || Object.values(data.tools).some((t) => !valid(t) || !t.types?.includes("object"))) throw new Error();
      return data;
    } finally {
      await handle.close();
    }
  } catch {
    throw new Problem("Invalid baseline. Supply an MCP Compat snapshot of at most 8 MiB.");
  }
}
function allowsAdditionalKey(node) {
  if (!Number.isFinite(node.maxProperties)) return true;
  const declared = (node.required ?? []).filter((key) => own(node.properties ?? {}, key));
  return declared.length < node.maxProperties;
}
function effectiveBound(node, inclusiveKey, exclusiveKey, tighter) {
  const inclusive = node[inclusiveKey];
  const exclusive = node[exclusiveKey];
  if (Number.isFinite(exclusive) && (!Number.isFinite(inclusive) || exclusive === inclusive || tighter(exclusive, inclusive)))
    return { value: exclusive, key: exclusiveKey, exclusive: true };
  if (Number.isFinite(inclusive)) return { value: inclusive, key: inclusiveKey, exclusive: false };
}
function integerEndpoint({ value, exclusive }, lower) {
  if (lower) return exclusive ? BigInt(Math.floor(value)) + 1n : BigInt(Math.ceil(value));
  return exclusive ? BigInt(Math.ceil(value)) - 1n : BigInt(Math.floor(value));
}
async function compareBaseline(file, contracts, protocol) {
  const { tools: before, protocol: previous } = await readBaseline(file);
  const changes = [];
  let partial = false;
  const mismatch = previous && protocol && previous !== protocol;
  const fail = (message2) => changes.push({ status: "fail", message: message2 });
  function compareTypes(old, now, path) {
    const allows = (type) => now.includes(type) || type === "integer" && now.includes("number");
    if (now && (!old || old.some((t) => !allows(t))))
      fail(`${path} narrowed its accepted types from ${old?.join("|") || "any"} to ${now.join("|")}.`);
  }
  function walk(old, now, path) {
    if (old.opaque || now.opaque) partial = true;
    compareTypes(old.types, now.types, path);
    if (old.valueTypes && allowsAdditionalKey(old)) compareTypes(old.valueTypes, now.valueTypes, path + "[*]");
    if (now.choices) {
      const allowed = new Set(now.choices);
      for (const value of now[legacyChoices] ?? []) allowed.add(value);
      if (!old.choices || old.choices.some((v) => !allowed.has(v))) fail(`${path} restricts allowed values.`);
    }
    for (const key of now.required ?? []) {
      if (!old.required?.includes(key)) fail(`${path}.${key} is now required.`);
    }
    if (now.closed && !old.closed) fail(`${path} now rejects additional properties.`);
    if (now.uniqueItems === true && old.uniqueItems !== true && !(Number.isFinite(old.maxItems) && old.maxItems <= 1)) fail(`${path} now requires unique items.`);
    const integerOnly = old.types?.includes("integer") && !old.types.includes("number");
    const acceptsNumbers = !old.types || integerOnly || old.types.includes("number");
    for (const [inclusiveKey, exclusiveKey] of acceptsNumbers ? numericBounds : []) {
      const lower = inclusiveKey === "minimum";
      const tighter = (a, b) => lower ? a > b : a < b;
      const next = effectiveBound(now, inclusiveKey, exclusiveKey, tighter);
      if (!next) continue;
      const previous2 = effectiveBound(old, inclusiveKey, exclusiveKey, tighter);
      if (!previous2 || (integerOnly ? tighter(integerEndpoint(next, lower), integerEndpoint(previous2, lower)) : tighter(next.value, previous2.value) || next.value === previous2.value && next.exclusive && !previous2.exclusive))
        fail(`${path} tightened ${next.key}.`);
    }
    for (const key of sizeBounds) {
      if (!own(now, key)) continue;
      if (key === "maxItems" && old.types && !old.types.includes("array")) continue;
      if (now[key] === 0 && key.startsWith("min")) continue;
      if (key === "minProperties" && now[key] <= new Set(old.required ?? []).size) continue;
      if (key.endsWith("Length") && old.types && !old.types.includes("string")) continue;
      if (!own(old, key) || (key.startsWith("min") ? now[key] > old[key] : now[key] < old[key]))
        fail(`${path} tightened ${key}.`);
    }
    for (const [key, value] of Object.entries(old.properties ?? {})) {
      if (!own(now.properties ?? {}, key)) fail(`${path}.${key} was removed from the input schema.`);
      else walk(value, now.properties[key], path + "." + key);
    }
    if (now.items && old.maxItems !== 0 && now.maxItems !== 0) walk(old.items ?? {}, now.items, path + "[]");
  }
  for (const [name, old] of Object.entries(before)) {
    if (!contracts.has(name)) fail(`Tool "${name}" was removed.`);
    else walk(old, contracts.get(name), name);
  }
  if (partial) changes.push({ status: "warn", message: "Complex constraints detected. Review references, patterns and composition manually." });
  if (mismatch) changes.unshift({ status: "warn", message: "The negotiated protocol changed. Pin the same --protocol for both runs before attributing a difference to a release." });
  return changes;
}

// package.json
var package_default = {
  name: "mcp-bundle-checker",
  version: "0.5.0",
  description: "Check MCP bundles, validate tool schemas, test tools over stdio or Streamable HTTP, and catch breaking changes.",
  type: "module",
  bin: {
    "mcp-compat": "dist/cli.cjs"
  },
  files: [
    "dist/cli.cjs",
    "dist/schema.cjs",
    "THIRD_PARTY.md",
    "CHANGELOG.md",
    "examples/hello",
    "examples/hello.tests.json",
    "examples/everything.tests.json",
    "examples/azure.tests.json",
    "docs/guide.md",
    "docs/mark.svg",
    "LICENSE"
  ],
  engines: {
    node: ">=22"
  },
  scripts: {
    build: "node scripts/build.js",
    test: "node --test test/*.test.js",
    prepack: "node scripts/build.js"
  },
  keywords: [
    "mcp",
    "mcpb",
    "cli",
    "compatibility",
    "stdio",
    "streamable-http",
    "github-actions"
  ],
  author: "davynaut",
  license: "MIT",
  homepage: "https://github.com/davynaut/mcp-compat#readme",
  repository: {
    type: "git",
    url: "git+https://github.com/davynaut/mcp-compat.git"
  },
  bugs: "https://github.com/davynaut/mcp-compat/issues",
  devDependencies: {
    "@anthropic-ai/mcpb": "2.1.2",
    ajv: "8.20.0",
    "ajv-formats": "3.0.1",
    esbuild: "0.28.2",
    yauzl: "3.4.0",
    yazl: "3.3.1"
  }
};

// src/protocol.js
var modern = "2026-07-28";
var legacy = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
var clientInfo = { name: "mcp-compat", version: package_default.version };
var _meta = {
  "io.modelcontextprotocol/protocolVersion": modern,
  "io.modelcontextprotocol/clientInfo": clientInfo,
  "io.modelcontextprotocol/clientCapabilities": {}
};
var record2 = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
async function resolveLaunch(bundle, file) {
  const { root, manifest } = bundle;
  const config = launchConfig(manifest.server, process.platform);
  let input = {};
  if (file) {
    try {
      input = JSON.parse(await (0, import_promises7.readFile)(file, "utf8"));
    } catch {
      throw new Problem("Could not read --config as JSON.");
    }
    if (!record2(input)) throw new Problem("--config must contain a JSON object.");
  }
  const vars = /* @__PURE__ */ new Map([["__dirname", root], ["/", import_node_path5.sep], ["pathSeparator", import_node_path5.sep], ["HOME", (0, import_node_os3.homedir)()]]);
  for (const [key, option] of Object.entries(manifest.user_config ?? {})) {
    const value = Object.hasOwn(input, key) ? input[key] : option.default;
    const values = Array.isArray(value) ? value : [value];
    if (option.required && (!values.length || values.some((item) => item == null || item === ""))) {
      throw new Problem(`Required user_config.${key} is missing. Provide a test value with --config.`);
    }
    if (option.type === "number" && value !== void 0) {
      if (!Number.isFinite(value)) throw new Problem(`user_config.${key} must be a number.`);
      if (value < option.min) throw new Problem(`user_config.${key} must be at least ${option.min}.`);
      if (value > option.max) throw new Problem(`user_config.${key} must be at most ${option.max}.`);
    }
    vars.set("user_config." + key, value ?? "");
  }
  function expand(str) {
    return str.replace(/\$\{([^}]+)\}/g, (_, name) => {
      if (!vars.has(name) || Array.isArray(vars.get(name))) throw new Problem(`Cannot expand ${name} in this position.`);
      return String(vars.get(name));
    });
  }
  const args = config.args.flatMap((arg) => {
    const key = arg.match(/^\$\{([^}]+)\}$/)?.[1];
    if (Array.isArray(vars.get(key))) return vars.get(key).map(String);
    return [expand(arg)];
  });
  const env = /* @__PURE__ */ Object.create(null);
  for (const name of [
    "PATH",
    "SYSTEMROOT",
    "COMSPEC",
    "PATHEXT",
    "TEMP",
    "TMP",
    "TMPDIR",
    "HOME",
    "USERPROFILE",
    "APPDATA",
    "LOCALAPPDATA",
    "LANG",
    "LC_ALL"
  ]) {
    if (process.env[name]) env[name] = process.env[name];
  }
  for (const [key, value] of Object.entries(config.env)) env[key] = expand(value);
  let command = expand(config.command);
  if (bundle.entries.has(command)) command = (0, import_node_path5.join)(root, command);
  if (command === "node" || process.platform === "win32" && command === "node.exe") command = process.execPath;
  return { command, args, env };
}
function connect(child) {
  let pending, failure, seq = 0, buffer = "";
  const fail = (problem) => {
    failure ??= problem;
    pending?.finish(failure);
  };
  const send = (message2) => child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...message2 }) + "\n");
  child.stderr.resume();
  child.on("error", (error) => fail(new Problem(error.code === "ENOENT" ? "Launch command not found. Install the runtime or fix the platform override." : "Server could not start. Check its executable permissions and platform.")));
  child.on("exit", (code) => fail(new Problem(`Server exited before completing checks (exit ${code ?? "signal"}). Run your launcher locally for details.`)));
  child.stdin.on("error", () => fail(new Problem("Server closed its input early.")));
  child.stdout.on("error", () => fail(new Problem("Reading server output failed.")));
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    buffer += chunk;
    while (!failure) {
      const end = buffer.indexOf("\n");
      if ((end < 0 ? buffer.length : end) > 4194304) return fail(new Problem("Server message exceeds 4 MiB."));
      if (end < 0) break;
      const line = buffer.slice(0, end).trim();
      buffer = buffer.slice(end + 1);
      if (!line) continue;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        return fail(new Problem("Non-JSON output on stdout. Send server logs to stderr."));
      }
      if (!record2(msg) || msg.jsonrpc !== "2.0") return fail(new Problem("Expected a JSON-RPC 2.0 message."));
      if (typeof msg.method === "string") {
        if (msg.id != null) send(msg.method === "ping" ? { id: msg.id, result: {} } : { id: msg.id, error: { code: -32601, message: "Method not supported" } });
      } else if (pending && msg.id === pending.id) {
        if (Object.hasOwn(msg, "result") === Object.hasOwn(msg, "error") || msg.error !== void 0 && !Number.isInteger(msg.error?.code)) {
          return fail(new Problem("Malformed JSON-RPC response."));
        }
        pending.finish(null, msg);
      }
    }
    if (failure) child.stdout.pause();
  });
  function request(method, params, ms) {
    return new Promise((resolve5, reject) => {
      if (failure) return reject(failure);
      if (ms <= 0) return reject(new Problem(`Timed out before ${method}. Increase --timeout.`));
      const id = ++seq;
      const timer = setTimeout(() => {
        if (method === "server/discover") pending.finish(null, null);
        else pending.finish(new Problem(`Timed out waiting for ${method}. Check startup or increase --timeout.`));
      }, ms);
      pending = { id, finish(error, value) {
        clearTimeout(timer);
        pending = void 0;
        if (error) reject(error);
        else resolve5(value);
      } };
      send({ id, method, params });
    });
  }
  return { request, send };
}
function result(reply, method) {
  if (reply.error) throw new Problem(`${method} failed (JSON-RPC ${reply.error.code}).`);
  if (!record2(reply.result)) throw new Problem(`Invalid ${method} response.`);
  return reply.result;
}
async function negotiate(rpc, remaining, mode) {
  if (mode !== "legacy") {
    const limit2 = mode === "modern" ? remaining() : Math.min(2500, Math.ceil(remaining() / 2));
    const reply2 = await rpc.request("server/discover", { _meta }, limit2);
    if (reply2 && !reply2.error) {
      const data2 = result(reply2, "server/discover");
      if (!Array.isArray(data2.supportedVersions) || !data2.supportedVersions.includes(modern)) {
        throw new Problem("server/discover did not advertise a supported modern protocol.");
      }
      return { version: modern, capabilities: data2.capabilities };
    }
    if (mode === "modern" || reply2?.error?.code === -32022) {
      if (!reply2) throw new Problem("Timed out waiting for server/discover.");
      result(reply2, "server/discover");
    }
  }
  const reply = await rpc.request("initialize", { protocolVersion: legacy[0], clientInfo, capabilities: {} }, remaining());
  const data = result(reply, "initialize");
  if (!legacy.includes(data.protocolVersion)) throw new Problem("Unsupported initialize protocol version.");
  if (!data.serverInfo?.name || !data.serverInfo?.version) throw new Problem("initialize is missing serverInfo name or version.");
  await rpc.send({ method: "notifications/initialized" }, remaining());
  return { version: data.protocolVersion, capabilities: data.capabilities };
}
async function listTools(rpc, version, remaining, contracts, wanted, definitions) {
  const names = /* @__PURE__ */ new Set(), cursors = /* @__PURE__ */ new Set();
  let contractBytes = 0;
  let cursor;
  for (let page = 0; page < 100; page++) {
    const params = version === modern ? { _meta } : {};
    if (cursor !== void 0) params.cursor = cursor;
    const data = result(await rpc.request("tools/list", params, remaining()), "tools/list");
    if (!Array.isArray(data.tools)) throw new Problem("tools/list must return a tools array.");
    for (const tool of data.tools) {
      if (typeof tool?.name !== "string" || !tool.name.trim()) {
        throw new Problem("Each tool needs a name and object inputSchema.");
      }
      if (tool.inputSchema?.type !== "object") {
        if (wanted === null) throw new Problem('Tool "' + tool.name + '": Invalid or unsupported input schema.');
        throw new Problem("Each tool needs a name and object inputSchema.");
      }
      if (names.has(tool.name)) throw new Problem("Duplicate tool name in tools/list.");
      names.add(tool.name);
      if (wanted === null || wanted?.has(tool.name)) {
        const { inputSchema, annotations: annotations2 } = tool;
        const def = { inputSchema, annotations: annotations2 };
        if (Object.hasOwn(tool, "outputSchema")) def.outputSchema = tool.outputSchema;
        contractBytes += Buffer.byteLength(JSON.stringify(def));
        if (contractBytes > 8 * 1024 * 1024) throw new Problem("Selected schemas and contracts exceed 8 MiB.");
        definitions.set(tool.name, def);
      }
      if (contracts) {
        const fields = shape(tool.inputSchema);
        contractBytes += Buffer.byteLength(tool.name) + Buffer.byteLength(JSON.stringify(fields));
        if (contractBytes > 8 * 1024 * 1024) throw new Problem("Tool contracts exceed 8 MiB.");
        contracts.set(tool.name, fields);
      }
      if (names.size > 1e4) throw new Problem("Tool list exceeds 10,000 entries.");
    }
    cursor = data.nextCursor;
    if (cursor === void 0) return [...names].sort();
    if (typeof cursor !== "string" || !cursor || cursors.has(cursor)) throw new Problem("Invalid or repeated tools/list cursor.");
    cursors.add(cursor);
  }
  throw new Problem("Too many tools/list pages.");
}
async function stop(child) {
  if (child.pid && child.exitCode === null && child.signalCode === null) {
    await new Promise((resolve5) => {
      const kill = setTimeout(() => {
        if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
      }, 300);
      const limit2 = setTimeout(resolve5, 1e3);
      child.once("close", () => {
        clearTimeout(kill);
        clearTimeout(limit2);
        resolve5();
      });
      child.stdin.end();
    });
  }
  child.stdin.destroy();
  child.stdout.destroy();
  child.stderr.destroy();
}
async function probe(bundle, options2, report, { contracts, onHandshake, onDiscovery, onWarning }) {
  const deadline = Date.now() + options2.timeout;
  let child, rpc;
  try {
    if (options2.url) rpc = httpTransport(options2.url, options2.protocol, onWarning);
    else {
      const { command, args, env } = await resolveLaunch(bundle, options2.config);
      child = (0, import_node_child_process.spawn)(command, args, { cwd: bundle.root, env, shell: false, windowsHide: true });
      rpc = connect(child);
    }
    const remaining = () => deadline - Date.now();
    const { version, capabilities } = await negotiate(rpc, remaining, options2.protocol);
    if (!record2(capabilities)) throw new Problem("Handshake is missing server capabilities.");
    report.protocol = version;
    onHandshake(version);
    const wanted = options2.validateSchemas ? null : options2.tests && new Set(options2.tests.map((t) => t.tool));
    const definitions = /* @__PURE__ */ new Map();
    report.tools = null;
    if (Object.hasOwn(capabilities, "tools")) {
      if (!record2(capabilities.tools)) throw new Problem("Invalid tools capability.");
      report.tools = await listTools(rpc, version, remaining, contracts, wanted, definitions);
    }
    const required = /* @__PURE__ */ new Set([...(bundle?.manifest.tools ?? []).map((t) => t.name), ...options2.require]);
    const discovered = new Set(report.tools ?? []);
    const missing = [...required].filter((name) => !discovered.has(name));
    if (missing.length) {
      const label2 = missing.length === 1 ? "tool" : "tools";
      throw new Problem(`Missing required ${label2}: ${missing.join(", ")}`);
    }
    await onDiscovery({
      definitions,
      remaining,
      call: (test, ms, headers) => rpc.request("tools/call", {
        ...version === modern ? { _meta } : {},
        name: test.tool,
        arguments: test.arguments
      }, ms, headers)
    });
  } finally {
    if (child) await stop(child);
    else await rpc?.close();
  }
}

// src/terminal.js
var import_node_path6 = require("node:path");
var import_promises8 = require("node:readline/promises");
var plain = (text) => String(text).replace(/[\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/g, " ").slice(0, 500);
function presentation(path) {
  return { name: plain((0, import_node_path6.basename)((0, import_node_path6.resolve)(path))), started: (/* @__PURE__ */ new Date()).toISOString(), events: /* @__PURE__ */ new Map() };
}
function detail(check2, report) {
  if (check2.stage === "tools" && check2.status === "pass" && report.tools) {
    const n = report.tools.length;
    return `${n} tool${n === 1 ? "" : "s"} discovered`;
  }
  return check2.message + (check2.fix ? " Fix: " + check2.fix : "");
}
function suiteSummary(report) {
  const s = report.toolTests;
  if (!s) return "";
  if (s.dryRun) return "Dry run \xB7 " + s.failed + " invalid \xB7 no tool calls";
  return s.passed + " passed \xB7 " + s.failed + " failed \xB7 " + s.skipped + " skipped \xB7 " + s.covered + "/" + (report.tools?.length ?? "\u2014") + " tools with passing tests";
}
function terminal(view, { color = false, live = false } = {}) {
  const paint = (code, s) => color ? `\x1B[${code}m${s}\x1B[0m` : s;
  const tone = { pass: 32, fail: 31, skip: 90, warn: 33 };
  const time = (iso) => paint(90, iso.slice(11, 23) + "  ");
  function header(report) {
    const host2 = `${report.platform}/${report.arch}  ${report.mode}`;
    return `${paint("1;34", "MCP Compat")} ${paint(90, report.version)}    ${view.name}    ${host2}`;
  }
  function row(c, report) {
    const event = view.events.get(c);
    const stamp = live ? time(event.at) : "";
    let message2 = detail(c, report);
    if (event.permission) {
      const { path, actual, suggested } = event.permission;
      const target = c.message.split(" ")[0].padEnd(6);
      message2 = `${target}  ${plain(path)}  ${actual} -> ${suggested}  missing owner execute bit.` + (c.fix ? " " + c.fix : "");
    }
    return stamp + paint(tone[c.status], c.status.toUpperCase().padEnd(5)) + "  " + c.stage.padEnd(9) + message2;
  }
  function footer(report) {
    const verdict = report.ok ? "PASS" : "FAIL";
    return (report.toolTests ? suiteSummary(report) + "\n" : "") + paint(report.ok ? "1;32" : "1;31", verdict) + `  ${report.durationMs} ms` + (live ? "  " + view.started.slice(0, 10) + " UTC" : "");
  }
  if (live) {
    return {
      start: (report) => console.log(header(report)),
      step: (check2, report) => console.log(row(check2, report)),
      finish: (report) => console.log(footer(report))
    };
  }
  return {
    format: (report) => [
      header(report),
      ...report.checks.map((c) => row(c, report)),
      footer(report)
    ].join("\n")
  };
}
async function inspectResult(view, report) {
  if (!process.stdin.isTTY || !process.stdout.isTTY || process.env.CI) return;
  const rl = (0, import_promises8.createInterface)({ input: process.stdin, output: process.stdout });
  try {
    for await (const line of promptLines(rl)) {
      if (line === "" || line === "q") break;
      if (line === "d") {
        for (const c of report.checks) {
          const event = view.events.get(c);
          console.log(`${event.at}  ${c.stage}  ${detail(c, report)}`);
          if (event.permission) console.log("  Restore the execute bit in the archive before distribution.");
        }
      } else if (line === "t") {
        console.log(report.tools?.map(plain).join("\n") || "No tools listed.");
      }
    }
  } finally {
    rl.close();
  }
}
async function* promptLines(rl) {
  rl.setPrompt("d details   t tools   Enter quit  > ");
  rl.prompt();
  for await (const line of rl) {
    yield line.trim().toLowerCase();
    rl.prompt();
  }
}

// docs/mark.svg
var mark_default = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32" fill="none" role="img" aria-label="MCP Compat">\n  <path stroke="#427bdb" stroke-width="3" stroke-linejoin="round" d="M10 4H4v24h6M22 4h6v24h-6"/>\n  <path stroke="#427bdb" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" d="m10 16 4 4 8-9"/>\n</svg>\n';

// src/report.js
var escape = (s) => String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
var safe = (s) => escape(plain(s));
var count = (report) => report.tools === null ? "\u2014" : String(report.tools.length);
var host = (report) => `${report.platform}/${report.arch}`;
var clock = (view, check2) => view.events.get(check2).at.slice(11, 23);
function junitReport(view, report) {
  const xml = (value) => safe(value).toWellFormed().replace(/[\ufffe\uffff]/g, "").replaceAll('"', "&quot;");
  const cases = (report.toolTests?.cases ?? []).map((c) => ({ ...c, group: c.tool }));
  for (const c of report.checks) {
    if (c.caseIndex !== void 0 || report.toolTests && c.status !== "fail") continue;
    cases.push({ name: c.stage + " " + (cases.length + 1), group: "compat", status: c.status, reason: c.message });
  }
  const count2 = (status) => cases.filter((c) => c.status === status).length;
  const lines = cases.map((c) => {
    const result2 = c.status === "fail" ? '<failure message="' + xml(c.reason) + '"/>' : c.status === "skip" ? "<skipped/>" : "";
    return '  <testcase classname="' + xml(c.group) + '" name="' + xml(c.name) + '" time="' + (c.durationMs ?? 0) / 1e3 + '">' + result2 + "</testcase>";
  });
  return '<?xml version="1.0" encoding="UTF-8"?>\n<testsuite name="' + xml(view.name) + '" tests="' + cases.length + '" failures="' + count2("fail") + '" skipped="' + count2("skip") + '" time="' + report.durationMs / 1e3 + '">\n' + lines.join("\n") + "\n</testsuite>\n";
}
function actionSummary(view, report) {
  const status = report.ok ? "pass" : "fail";
  const checks = report.checks.map((c) => `| ${clock(view, c)} | ${c.stage} | **${c.status}** |`);
  const messages = report.checks.map((c) => {
    const perm = view.events.get(c).permission;
    return `${c.stage.padEnd(9)}${detail(c, report)}` + (perm ? `
         ${perm.actual} -> ${perm.suggested} (add owner execute)` : "");
  });
  const text = escape(messages.join("\n").slice(0, 3e4));
  return [
    `### MCP Compat \xB7 ${status}`,
    "",
    `${host(report)} \xB7 ${report.mode} \xB7 ${report.durationMs} ms \xB7 MCP ${report.protocol ?? "\u2014"} \xB7 Tools ${count(report)}`,
    "",
    ...report.toolTests ? [suiteSummary(report), ""] : [],
    "| UTC | Check | Result |",
    "| --- | --- | --- |",
    ...checks.slice(0, 50),
    ...checks.length > 50 ? ["", "See the job log for additional checks."] : [],
    "",
    `<details${report.ok ? "" : " open"}><summary>Diagnostics</summary>`,
    "",
    `<pre>${text}</pre>`,
    "",
    "</details>",
    ""
  ].join("\n");
}
var css = `
:root{color-scheme:light dark;--paper:#fff;--ink:#192331;--dim:#556477;--line:#d7dfe9;--bg:#f5f7fa;--pass:#157044;--fail:#b2262e;--warn:#975207;--blue:#245dae}
@media(prefers-color-scheme:dark){:root{--paper:#101419;--ink:#edf1f7;--dim:#a0acbd;--line:#323c48;--bg:#171e26;--pass:#67d397;--fail:#ff9188;--warn:#edbd70;--blue:#83b4ff}}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font:15px/1.55 system-ui,sans-serif}
main{max-width:980px;padding:0 32px;margin:auto}
header,footer,.heading,nav,header span{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
header,footer,.heading{justify-content:space-between}
header{padding:24px 0;border-bottom:1px solid var(--line)}
header strong{font-size:17px;letter-spacing:-.04em}
header svg{width:27px;height:27px}
code,time,.state,summary,li{font:14px/1.65 ui-monospace,SFMono-Regular,Consolas,"Liberation Mono",monospace}
time,small,footer,dt,.skip{color:var(--dim);font-size:13px}
h1{font-size:clamp(22px,4vw,32px);line-height:1.2;letter-spacing:-.04em;margin:0;overflow-wrap:anywhere;min-width:0}
.heading{margin:40px 0 24px}
h2{font-size:18px;letter-spacing:-.025em;margin:32px 0 12px}
dl{margin:0;display:grid;grid-template-columns:repeat(5,1fr);gap:18px;background:var(--bg);padding:18px 20px;border-radius:5px}
dd{margin:3px 0 0}
.row{display:grid;grid-template-columns:128px 100px 84px 1fr;align-items:baseline;gap:8px;padding:14px 0;border-bottom:1px solid var(--line);overflow-wrap:anywhere}
.row small{font-size:13px;font-family:system-ui,sans-serif}
.state{font-weight:700;text-transform:uppercase;letter-spacing:.04em}
.pass{color:var(--pass)}.fail{color:var(--fail)}.warn{color:var(--warn)}
details{border-bottom:1px solid var(--line);padding:12px 0}
summary{color:var(--blue);cursor:pointer;font-weight:600}
summary:focus-visible{outline:2px solid var(--blue);outline-offset:3px}
p,li{overflow-wrap:anywhere}
details p{margin:12px 0}
ul{columns:2;list-style:none;padding:0}
li{break-inside:avoid;padding:3px 0}
footer{border-top:1px solid var(--line);margin:44px 0 24px;padding-top:16px}
@media(max-width:760px){main{padding:0 18px}dl{grid-template-columns:1fr 1fr}.row{grid-template-columns:112px 1fr 60px}.row>div{grid-column:1/-1}.labels{display:none}ul{columns:1}}
@media print{.row{break-inside:avoid}main{padding:0}}
`;
function htmlReport(view, report) {
  const outcome = report.ok ? "pass" : "fail";
  const fields = [
    ["Host", host(report)],
    ["Mode", report.mode],
    ["Duration", report.durationMs + " ms"],
    ["MCP revision", report.protocol ?? "\u2014"],
    ["Tools", count(report)]
  ];
  const rows = report.checks.map((c) => `<div class="row" role="row">
    <time role="cell">${clock(view, c)}</time><code role="cell">${c.stage}</code>
    <span role="cell" class="state ${c.status}">${c.status}</span><div role="cell">${safe(detail(c, report))}</div>
  </div>`);
  const fixes = /* @__PURE__ */ new Map();
  for (const { permission: p } of view.events.values()) if (p) fixes.set(p.path, p);
  const modes = [...fixes.values()].map((p) => `<details open><summary>Launcher permissions</summary>
    <p><code>${safe(p.path)}</code></p>
    <p>Observed <code class="fail">${p.actual}</code> &nbsp; Suggested <code class="pass">${p.suggested}</code></p>
    <p>${report.repair?.path === p.path ? "Owner execute restored and SHA-256 verified. The publisher should preserve this permission in future builds." : "Use --fix on the matching Unix host or set owner execute when packing the launcher."}</p></details>`);
  const tools = report.tools?.length ? `<details><summary>Discovered tools (${count(report)})</summary>
    <ul>${report.tools.map((name) => `<li>${safe(name)}</li>`).join("")}</ul></details>` : "";
  const untestedTools = report.toolTests?.missingTools ?? [];
  const untested = untestedTools.length ? `<h2>Tools without tests</h2>
    <ul>${untestedTools.map((name) => `<li>${safe(name)}</li>`).join("")}</ul>` : "";
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${safe(view.name)} \xB7 MCP Compat \xB7 ${outcome}</title><style>${css}</style></head>
<body><main>
<header><span>${mark_default}<strong>MCP Compat</strong><small>v${report.version}</small></span>
<time>${view.started.slice(0, 19).replace("T", " ")} UTC</time></header>
<div class="heading"><h1>${safe(view.name)}</h1><span class="state ${outcome}">${outcome}</span></div>
<dl>${fields.map(([k, v]) => `<div><dt>${k}</dt><dd><code>${safe(v)}</code></dd></div>`).join("")}</dl>
${report.toolTests ? "<p>" + safe(suiteSummary(report)) + "</p>" : ""}
${untested}
<h2>Checks</h2><section role="table" aria-label="Check results">
<div class="row labels" role="row">${["Time (UTC)", "Stage", "Result", "Details"].map((label2) => `<small role="columnheader">${label2}</small>`).join("")}</div>
${rows.join("\n")}</section>
${modes.join("\n")}${tools}
<details><summary>Run details</summary><p>${report.mode === "static" ? "The server was not run." : report.toolTests ? "Tool calls attempted " + report.toolTests.called + ". Only the specified cases were checked." : "Runtime checks apply only to the host shown above. Tool discovery does not call tools."}</p>
<p>Started <code>${view.started}</code></p></details>
<footer><span>MCP Compat \xB7 Local report</span><span>${report.checks.length} check results</span></footer>
</main></body></html>
`;
}

// src/tool-tests.js
var import_promises9 = require("node:fs/promises");
var import_node_path7 = require("node:path");
var import_node_util = require("node:util");
var import_node_worker_threads = require("node:worker_threads");
var record3 = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
var keys = (v, allowed) => record3(v) && Object.keys(v).every((k) => allowed.includes(k));
var label = (s) => typeof s === "string" && s.length <= 128 && s.trim() === s && s && !/[\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/.test(s);
var types = ["text", "image", "audio", "resource", "resource_link"];
var positive = (n) => Number.isSafeInteger(n) && n > 0 && n <= 12e4;
async function loadSuite(path) {
  let suite;
  try {
    const file = await (0, import_promises9.open)(path, "r");
    try {
      const stat = await file.stat();
      if (!stat.isFile() || stat.size > 1024 * 1024) throw Error();
      suite = JSON.parse(await file.readFile("utf8"), (_, value) => {
        if (typeof value === "number" && !Number.isFinite(value)) throw Error();
        if (Number.isInteger(value) && !Number.isSafeInteger(value)) {
          throw new Problem("Tool test integers must be within the JavaScript safe integer range. Use strings for larger IDs if the tool accepts them.");
        }
        return value;
      });
    } finally {
      await file.close();
    }
  } catch (error) {
    if (error instanceof Problem) throw error;
    throw new Problem("Provide --tool-tests with a valid JSON file of at most 1 MiB.");
  }
  if (!keys(suite, ["version", "tests"]) || suite.version !== 1 || !Array.isArray(suite.tests) || !suite.tests.length || suite.tests.length > 100) {
    throw new Problem("Expected a version 1 test suite with 1 to 100 tests.");
  }
  const seen = /* @__PURE__ */ new Set();
  for (const [i, t] of suite.tests.entries()) {
    const prefix = "Tool test " + (i + 1) + ". ";
    if (!keys(t, ["name", "tool", "arguments", "expect", "allowSideEffects", "timeoutMs", "maxDurationMs"]) || !label(t.name) || !label(t.tool) || seen.has(t.name) || !record3(t.arguments) || "allowSideEffects" in t && typeof t.allowSideEffects !== "boolean" || "timeoutMs" in t && !positive(t.timeoutMs) || "maxDurationMs" in t && !positive(t.maxDurationMs)) {
      throw new Problem(prefix + "Check the unique name, tool, arguments object, time limits and case keys.");
    }
    seen.add(t.name);
    const e = t.expect;
    if (!keys(e, ["text", "textContains", "structuredContent", "json", "isError", "contentType"]) || !Object.keys(e).length || "text" in e && typeof e.text !== "string" || "textContains" in e && (typeof e.textContains !== "string" || !e.textContains.length) || "isError" in e && typeof e.isError !== "boolean" || "contentType" in e && !types.includes(e.contentType)) {
      throw new Problem(prefix + "Provide an expect object with valid assertions.");
    }
  }
  return suite.tests;
}
function validator(remaining) {
  const worker = new import_node_worker_threads.Worker((0, import_node_path7.join)(__dirname, "schema.cjs"), {
    env: {},
    execArgv: [],
    resourceLimits: { maxOldGenerationSizeMb: 96, stackSizeMb: 4 }
  });
  let pending, stopped = false;
  const failed = () => {
    stopped = true;
    pending?.(new Problem("Schema validation failed or exceeded its time limit."));
  };
  worker.on("error", failed);
  worker.on("exit", failed);
  worker.on("message", (result2) => pending?.(null, result2));
  return {
    validate(job) {
      return new Promise((resolve5, reject) => {
        const ms = Math.min(3e3, remaining());
        if (stopped || ms <= 0) return reject(new Problem("No time left for schema validation."));
        const timer = setTimeout(failed, ms);
        pending = (err, message2) => {
          clearTimeout(timer);
          pending = void 0;
          if (err) reject(err);
          else resolve5(message2);
        };
        try {
          worker.postMessage(job);
        } catch {
          failed();
        }
      });
    },
    close: () => worker.terminate()
  };
}
async function validateToolSchemas({ definitions, remaining }, add) {
  if (!definitions.size) {
    add("skip", "No tool schemas to compile.");
    return true;
  }
  const worker = validator(remaining);
  let failures = 0;
  try {
    for (const [tool, schema] of definitions) {
      let error;
      try {
        error = await worker.validate({ tool, schema, compileOnly: true });
      } catch (err) {
        add("fail", 'Tool "' + tool + '": ' + (err instanceof Problem ? err.message : "Could not compile schemas."));
        return false;
      }
      if (error && ++failures <= 50) add("fail", 'Tool "' + tool + '": ' + error);
    }
    if (failures > 50) add("warn", "Showing up to 50 schema failures.");
    if (failures) return false;
    const count2 = definitions.size;
    add("pass", `Compiled schemas for ${count2} tool${count2 === 1 ? "" : "s"}. No tools called during schema validation.`);
    return true;
  } finally {
    await worker.close();
  }
}
function validBlock(block) {
  if (!record3(block)) return false;
  switch (block.type) {
    case "text":
      return typeof block.text === "string";
    case "image":
    case "audio":
      return typeof block.data === "string" && typeof block.mimeType === "string";
    case "resource_link":
      return typeof block.uri === "string" && typeof block.name === "string";
    case "resource":
      return typeof block.resource?.uri === "string" && (typeof block.resource.text === "string" || typeof block.resource.blob === "string");
    default:
      return false;
  }
}
async function assertResult(t, reply, schema, worker, elapsed) {
  if (reply.error) return "tools/call failed (JSON-RPC " + reply.error.code + ").";
  const r = reply.result, e = t.expect;
  if (r?.resultType === "input_required") return "Tool requires additional input. No retry was sent.";
  if (!record3(r) || "resultType" in r && r.resultType !== "complete" || "isError" in r && typeof r.isError !== "boolean" || !Array.isArray(r.content) || !r.content.every(validBlock)) return "Malformed tool result.";
  if ((r.isError ?? false) !== (e.isError ?? false)) {
    return r.isError ? "Tool returned isError." : "Expected a tool error but the call succeeded.";
  }
  if (!r.isError && Object.hasOwn(schema, "outputSchema")) {
    if (!Object.hasOwn(r, "structuredContent")) return "Missing structuredContent for the advertised output schema.";
    const error = await worker.validate({ tool: t.tool, output: true, value: r.structuredContent });
    if (error) return error;
  }
  if ("contentType" in e && !r.content.some((b) => b.type === e.contentType)) return "Missing expected content type.";
  if ("structuredContent" in e && !(0, import_node_util.isDeepStrictEqual)(r.structuredContent, e.structuredContent)) {
    return "Structured content differs from the expected value.";
  }
  if ("text" in e || "textContains" in e || "json" in e) {
    const blocks = r.content.filter((b) => b.type === "text");
    if (!blocks.length) return "Missing text content.";
    const text = blocks.map((b) => b.text).join("\n");
    if ("text" in e && text !== e.text) return "Text differs from the expected value.";
    if ("textContains" in e && !text.includes(e.textContains)) return "Text is missing the expected substring.";
    if ("json" in e) {
      try {
        if (!(0, import_node_util.isDeepStrictEqual)(JSON.parse(text), e.json)) return "JSON text differs from the expected value.";
      } catch {
        return "Expected valid JSON in text content.";
      }
    }
  }
  if (elapsed > t.maxDurationMs) return "Call exceeded the expected " + t.maxDurationMs + " ms.";
  return null;
}
function initTests(options2) {
  return {
    dryRun: options2.dryRun,
    cases: options2.tests.map(({ name, tool }) => ({ name, tool, status: "skip", durationMs: 0 })),
    passed: 0,
    failed: 0,
    skipped: options2.tests.length,
    called: 0,
    covered: 0
  };
}
async function testTools({ options: options2, report, definitions, call, remaining, add }) {
  const tests = options2.tests, summary = report.toolTests;
  const worker = validator(remaining);
  const compiled = /* @__PURE__ */ new Set(), covered = /* @__PURE__ */ new Set();
  const headers = [];
  const finish = (i, error) => {
    const c = summary.cases[i];
    c.status = error ? "fail" : "pass";
    if (error) c.reason = error;
    summary[error ? "failed" : "passed"]++;
    summary.skipped--;
    add(c.status, c.name + " [" + c.tool + "] \xB7 " + c.durationMs + " ms" + (error ? " \xB7 " + error : ""), void 0, i);
  };
  async function preflight(t, i) {
    const definition = definitions.get(t.tool);
    if (!definition) return "Tool was not discovered.";
    const hints = definition.annotations;
    if (!t.allowSideEffects && (hints?.readOnlyHint !== true || hints.destructiveHint === true || hints.openWorldHint === true)) return "Review side effects. This case needs explicit allowSideEffects approval.";
    if (options2.url && report.protocol === "2026-07-28") {
      headers[i] = mirroredHeaders(t.tool, definition.inputSchema, t.arguments);
    }
    const error = await worker.validate({
      tool: t.tool,
      schema: compiled.has(t.tool) ? void 0 : definition,
      value: t.arguments
    });
    if (!error) compiled.add(t.tool);
    return error;
  }
  try {
    for (const [i, t] of tests.entries()) {
      try {
        const error = await preflight(t, i);
        if (error) finish(i, error);
      } catch (err) {
        finish(i, err instanceof Problem ? err.message : "Could not prepare the tool test.");
        break;
      }
    }
    if (options2.requireAll) {
      const planned = new Set(tests.map((t) => t.tool));
      summary.missingTools = report.tools?.filter((name) => !planned.has(name)) ?? [];
      if (summary.missingTools.length) {
        add("fail", summary.missingTools.length + " discovered tools have no test case.");
        return;
      }
    }
    if (summary.failed) return;
    if (options2.dryRun) {
      add("pass", tests.length + " cases validated. Dry run, no tools called.");
      return;
    }
    for (const [i, t] of tests.entries()) {
      const ms = Math.min(remaining(), t.timeoutMs ?? options2.timeout);
      if (ms <= 0) {
        add("fail", "Suite deadline reached. Remaining cases were skipped.");
        break;
      }
      const start = performance.now();
      const c = summary.cases[i];
      summary.called++;
      try {
        const reply = await call(t, ms, headers[i]);
        c.durationMs = Math.round(performance.now() - start);
        const error = await assertResult(t, reply, definitions.get(t.tool), worker, c.durationMs);
        finish(i, error);
        if (!error) {
          covered.add(t.tool);
          summary.covered = covered.size;
        }
      } catch (err) {
        c.durationMs = Math.round(performance.now() - start);
        finish(i, err instanceof Problem ? err.message : "Tool call could not be verified.");
        break;
      }
    }
  } finally {
    await worker.close();
  }
}

// src/diagnostics.js
var import_node_path8 = require("node:path");
function repair(stage, message2) {
  if (stage === "schemas") return "Check the tool schema and its JSON Schema draft. References must resolve offline.";
  if (stage === "call") return "Check the named case, advertised schemas and actual tool behavior in a trusted test environment.";
  if (stage === "repair") return "Use a trusted, user-owned bundle on the matching Unix host. Rebuild unsafe or incompatible launchers.";
  if (/execute bit/.test(message2)) return "Use --fix on the matching Unix host or pack the launcher with owner execute permission.";
  if (/missing file/.test(message2)) return "Match the manifest path and letter case to a file in the packed archive. Check ignore rules.";
  if (stage === "binary") return "Build for the indicated OS and CPU. Use platform_overrides for different launchers or limit compatibility.platforms.";
  if (/Invalid baseline/.test(message2)) return "Generate a new snapshot from the last known working release.";
  if (stage === "contract") {
    if (/now required/.test(message2)) return "Keep the new field optional and default it on the server, or version the tool.";
    if (/removed/.test(message2)) return "Keep the previous name as an alias until clients migrate.";
    return "Keep accepting inputs from the earlier release or publish a versioned tool.";
  }
  if (/missing required tool/i.test(message2)) return "Compare tools/list with manifest.tools and the required tools in CI.";
  if (/Invalid manifest/.test(message2)) return "Validate the listed fields against the declared manifest version, then repack.";
  if (/HTTP 40[13]/.test(message2)) return "Use an authorized endpoint. This probe does not send credentials.";
  if (stage === "runtime") return "Check the runtime and endpoint first. Try --protocol legacy to isolate a negotiation error.";
  if (stage === "tools") return "Inspect tools/list for unique names and object input schemas on every page.";
  return "Check the bundle root and manifest, then rebuild the archive and rerun the check.";
}
var clean = (s) => plain(s).replaceAll("##[", "# [").replaceAll("%", "%25");
var property = (s) => clean(s).replaceAll(",", "%2C").replaceAll(":", "%3A");
function annotations(options2, report) {
  let file = "";
  if (!options2.url) {
    const root = process.env.GITHUB_WORKSPACE || process.cwd();
    const path = (0, import_node_path8.relative)(root, (0, import_node_path8.resolve)(options2.path)).split(import_node_path8.sep).join("/");
    if (path && !path.startsWith("..") && !path.includes(":") && path.length < 480) {
      file = ",file=" + property(path.endsWith(".mcpb") ? path : path + "/manifest.json");
    } else if (!path) file = ",file=manifest.json";
  }
  return report.checks.filter((c) => ["fail", "warn"].includes(c.status)).sort((a, b) => Number(a.status === "warn") - Number(b.status === "warn")).slice(0, 10).map((c) => {
    const level = c.status === "fail" ? "error" : "warning";
    const source = ["files", "bundle", "binary"].includes(c.stage) ? file : "";
    return `::${level} title=MCP Compat \xB7 ${c.stage}${source}::${clean(c.message)}${c.fix ? " " + clean(c.fix) : ""}`;
  });
}
function badge(report) {
  const os = { win32: "Windows", darwin: "macOS", linux: "Linux" }[report.platform] ?? "host";
  const label2 = report.mode === "http" ? "MCP HTTP" : report.mode === "static" ? "MCP package" : `MCP ${os} ${report.arch}`;
  const warning = report.checks.some((c) => c.status === "warn");
  const state = !report.ok ? "failed" : warning ? "review" : "passed";
  const color = !report.ok ? "#bb3344" : warning ? "#935900" : "#11764c";
  const left = label2.length * 7 + 16, width = left + 60;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="22" role="img" aria-label="${label2} ${state}">
  <title>${label2} ${state}</title>
  <clipPath id="r"><rect width="${width}" height="22" rx="4"/></clipPath>
  <g clip-path="url(#r)"><rect width="${left}" height="22" fill="#324154"/><rect x="${left}" width="60" height="22" fill="${color}"/></g>
  <g fill="white" text-anchor="middle" font-family="Verdana,Arial,sans-serif" font-size="11">
    <text x="${left / 2}" y="15">${label2}</text><text x="${left + 30}" y="15">${state}</text>
  </g>
</svg>
`;
}

// src/cli.js
var usage = `MCP Compat ${package_default.version}  |  Check a bundle or MCP endpoint

  mcp-compat check <file.mcpb | directory> [options]
  mcp-compat http <https://host/mcp> [options]

  --arch CPU            Check native launchers against x64, arm64, ia32, arm or riscv64
  --snapshot FILE.json  Save tool input contracts from a successful discovery
  --baseline FILE.json  Compare discovery with an earlier snapshot
  --badge FILE.svg      Write a status badge for this check
  --run                 Launch a trusted stdio server (off by default)
  --fix                 Repair owner execute on a trusted native launcher and recheck
                        In place for directories, new .fixed folder for archives
  --fix-archive FILE    Repair an unsigned bundle before signing, writing a new .mcpb
  --tool-tests FILE     Call only tools in a trusted JSON test suite (local needs --run)
  --validate-schemas    Compile all discovered input and output schemas without calls
  --dry-run             Validate the suite after discovery without calling tools
  --require-all-tools   Fail before calls if any discovered tool lacks a case
  --junit FILE.xml      Write JUnit results for CI
  --require-tool NAME   Require a discovered tool, repeatable (needs --run)
  --config FILE         JSON object of test user_config values (needs --run)
  --protocol MODE       auto (default), modern, or legacy
  --timeout MS          Total handshake and tool budget, 10000 by default
  --json                Write a machine-readable report
  --interactive         Stream checks with UTC times and inspect results in a TTY
  --report FILE.html    Create a standalone HTML report without overwriting files
  --help, -h            Show this message
  --version, -v         Print the CLI version

  Exit 0 = passed, 1 = incompatible or check failed, 2 = invalid options.
  --run executes the bundle with your OS permissions. It is not a sandbox.`;
async function optionsFor(args) {
  const { values, positionals } = (0, import_node_util2.parseArgs)({ args, allowPositionals: true, options: {
    arch: { type: "string" },
    snapshot: { type: "string" },
    "fix-archive": { type: "string" },
    baseline: { type: "string" },
    badge: { type: "string" },
    "tool-tests": { type: "string" },
    "dry-run": { type: "boolean" },
    "validate-schemas": { type: "boolean" },
    "require-all-tools": { type: "boolean" },
    junit: { type: "string" },
    run: { type: "boolean" },
    json: { type: "boolean" },
    fix: { type: "boolean" },
    interactive: { type: "boolean" },
    report: { type: "string" },
    "require-tool": { type: "string", multiple: true },
    config: { type: "string" },
    protocol: { type: "string" },
    timeout: { type: "string" }
  } });
  const http = positionals[0] === "http";
  const fixArchive2 = values["fix-archive"];
  if (fixArchive2 !== void 0 && (http || values.run || values.fix || !/\.mcpb$/i.test(fixArchive2))) {
    throw new Problem("Use --fix-archive with a new .mcpb output and a local static check.");
  }
  if (positionals.length !== 2 || !http && positionals[0] !== "check" || !positionals[1]) {
    throw new Problem("Use mcp-compat check <bundle.mcpb | directory> or mcp-compat http <URL>.");
  }
  if (http && (values.arch || values.config || values.run)) throw new Problem("Use --arch, --config and --run only with local bundles.");
  if (values.fix && (http || values["dry-run"] || values.arch && values.arch !== process.arch)) {
    throw new Problem("Use --fix only with a trusted local bundle for this host, outside of dry runs.");
  }
  if (values.arch !== void 0 && !architectures.includes(values.arch)) throw new Problem("Invalid --arch. Use " + architectures.join(", ") + ".");
  if (values.run && values.arch && values.arch !== process.arch) throw new Problem("Use a static check for a different CPU architecture.");
  if (values.badge !== void 0 && !/\.svg$/i.test(values.badge)) throw new Problem("Use --badge with a new .svg file.");
  if (values.snapshot !== void 0 && !/\.json$/i.test(values.snapshot)) throw new Problem("Use --snapshot with a new .json file.");
  if (values.baseline === "") throw new Problem("Provide a snapshot for --baseline.");
  if (values.junit !== void 0 && !/\.xml$/i.test(values.junit)) throw new Problem("Use --junit with a new .xml file.");
  if (values["tool-tests"] === "" || (values["dry-run"] || values["require-all-tools"]) && !values["tool-tests"]) {
    throw new Problem("Provide --tool-tests with a JSON suite.");
  }
  const timeout = Number(values.timeout ?? 1e4);
  if (values.interactive && values.json) throw new Problem("Choose --interactive or --json.");
  if (values.report !== void 0 && !/\.html?$/i.test(values.report)) {
    throw new Problem("Use --report with a new .html file.");
  }
  if (!Number.isSafeInteger(timeout) || timeout < 100 || timeout > 12e4) {
    throw new Problem("Timeout must be an integer between 100 and 120000 ms.");
  }
  const protocol = values.protocol ?? "auto";
  if (!["auto", "modern", "legacy"].includes(protocol)) throw new Problem("Protocol must be auto, modern or legacy.");
  if (!http && !values.run && (values.config || values["require-tool"] || protocol !== "auto" || values.baseline || values.snapshot || values["tool-tests"] || values["validate-schemas"])) {
    throw new Problem("Config, tool checks and protocol selection require --run on local bundles.");
  }
  return {
    path: http ? "HTTP endpoint" : positionals[1],
    url: http ? endpoint(positionals[1]) : null,
    tests: values["tool-tests"] ? await loadSuite(values["tool-tests"]) : void 0,
    validateSchemas: Boolean(values["validate-schemas"]),
    dryRun: Boolean(values["dry-run"]),
    requireAll: Boolean(values["require-all-tools"]),
    junit: values.junit,
    arch: values.arch,
    snapshot: values.snapshot,
    baseline: values.baseline,
    badge: values.badge,
    run: http || Boolean(values.run),
    fix: Boolean(values.fix),
    fixArchive: fixArchive2,
    protocol,
    timeout,
    require: values["require-tool"] ?? [],
    config: values.config,
    interactive: values.interactive,
    report: values.report,
    json: values.json
  };
}
var explain = (error) => error instanceof Problem ? plain(error.message) : "Check failed unexpectedly. Check launch arguments and file permissions.";
async function check(options2, view, live) {
  const start = import_node_perf_hooks.performance.now();
  const report = {
    ok: false,
    platform: process.platform,
    arch: process.arch,
    version: package_default.version,
    mode: options2.url ? "http" : options2.run ? "run" : "static",
    protocol: null,
    tools: null,
    checks: []
  };
  const contracts = options2.snapshot || options2.baseline ? /* @__PURE__ */ new Map() : null;
  if (options2.tests) report.toolTests = initTests(options2);
  let stage = "bundle", bundle;
  live?.start(report);
  const add = (status, message2, permission, caseIndex) => {
    const c = { stage, status, message: plain(message2) };
    if (caseIndex !== void 0) c.caseIndex = caseIndex;
    if (status === "fail") c.fix = repair(stage, c.message);
    report.checks.push(c);
    view.events.set(c, { at: (/* @__PURE__ */ new Date()).toISOString(), permission });
    live?.step(c, report);
  };
  async function inspect() {
    if (!options2.url) {
      bundle = await openBundle(options2.path);
      add("pass", `MCPB ${bundle.version} \xB7 ${bundle.entries.size} files \xB7 ${bundle.manifest.server.type}`);
      stage = "files";
      const files = checkFiles(bundle);
      const { errors, warnings, platforms, permissions } = files;
      for (const message2 of warnings) add("warn", message2);
      stage = "binary";
      const binaries = await inspectLaunchers(bundle, platforms, options2);
      for (const { status, message: message2 } of binaries) add(status, message2);
      stage = "files";
      if (options2.fix || options2.fixArchive) {
        for (const message2 of errors.slice(0, 20)) add(permissions.has(message2) ? "warn" : "fail", message2, permissions.get(message2));
        stage = "repair";
        const result2 = options2.fixArchive ? await fixArchive(bundle, files, binaries, options2) : await fixLauncher(bundle, files, binaries, options2.path);
        if (result2) {
          const { change } = result2;
          report.repair = change;
          await bundle.dispose();
          bundle = result2.bundle;
          add("pass", change.path + " " + change.before + " -> " + change.after + " \xB7 verified unchanged SHA-256" + (change.archive ? " \xB7 wrote " + presentation(options2.fixArchive).name : change.copy ? " \xB7 extracted to " + view.name + ".fixed" : " \xB7 in place"));
        } else add("pass", "Owner execute already set. No changes needed.");
        stage = "files";
      } else {
        for (const message2 of errors.slice(0, 20)) add("fail", message2, permissions.get(message2));
      }
      if (report.checks.some((c) => c.status === "fail")) return;
      add("pass", "Launch paths checked for " + platforms.join(", "));
      if (options2.run && !platforms.includes(process.platform)) throw new Problem("The manifest does not support this operating system.");
    }
    if (!options2.run) {
      stage = "runtime";
      add("skip", "Static only. Use --run for a trusted bundle.");
    } else {
      stage = "runtime";
      const onHandshake = (version) => {
        add("pass", `Negotiated MCP ${version} on ${process.platform}/${process.arch}`);
        stage = "tools";
      };
      const onDiscovery = async (session) => {
        if (report.tools === null) add("skip", "Server does not advertise tools.");
        else add("pass", `${report.tools.length} discovered${report.tools.length ? " \xB7 " + report.tools.join(", ") : ""}`);
        if (options2.validateSchemas) {
          stage = "schemas";
          if (!await validateToolSchemas(session, add)) return;
        }
        if (options2.baseline) {
          stage = "contract";
          const changes = await compareBaseline(options2.baseline, contracts, report.protocol);
          for (const c of changes.filter((c2) => c2.status === "fail").concat(changes.filter((c2) => c2.status !== "fail")).slice(0, 50)) {
            add(c.status, c.message);
          }
          if (changes.length > 50) add("warn", "Showing up to 50 changes, failures first.");
          if (changes.some((c) => c.status === "fail")) return;
          add("pass", "No breaking changes found in the checked input fields.");
        }
        if (options2.tests) {
          stage = "call";
          await testTools({ options: options2, report, add, ...session });
        }
      };
      await probe(bundle, options2, report, {
        contracts,
        onHandshake,
        onDiscovery,
        onWarning: (message2) => add("warn", message2)
      });
    }
    report.ok = !report.checks.some((c) => c.status === "fail");
  }
  try {
    await inspect();
  } catch (error) {
    add("fail", explain(error));
  } finally {
    try {
      await bundle?.dispose();
    } catch {
      stage = "cleanup";
      add("fail", "Temporary bundle cleanup failed.");
      report.ok = false;
    }
    report.durationMs = Math.round(import_node_perf_hooks.performance.now() - start);
  }
  const outputFailure = (message2) => {
    const error = new Problem(message2);
    error.report = report;
    throw error;
  };
  if (options2.junit) {
    try {
      await (0, import_promises10.writeFile)(options2.junit, junitReport(view, report), { flag: "wx", mode: 384 });
    } catch {
      outputFailure("Could not write JUnit report. Use a new .xml file in an existing directory.");
    }
  }
  if (report.ok && options2.snapshot) {
    try {
      await (0, import_promises10.writeFile)(options2.snapshot, snapshot(contracts, report.protocol), { flag: "wx", mode: 384 });
    } catch {
      outputFailure("Could not write snapshot. Use a new file in an existing directory and keep it under 8 MiB.");
    }
  }
  if (options2.badge) {
    try {
      await (0, import_promises10.writeFile)(options2.badge, badge(report), { flag: "wx", mode: 420 });
    } catch {
      outputFailure("Could not write badge. Use a new file in an existing directory.");
    }
  }
  return report;
}
async function runAction() {
  const input = (key) => process.env["INPUT_" + key.toUpperCase()]?.trim();
  try {
    if (Boolean(input("bundle")) === Boolean(input("endpoint"))) throw new Problem("Set exactly one of bundle or endpoint.");
    const args = input("endpoint") ? ["http", input("endpoint")] : ["check", input("bundle")];
    for (const flag of ["run", "fix", "validate-schemas", "dry-run", "require-all-tools"]) {
      if (!["true", "false"].includes(input(flag) ?? "false")) throw new Problem(flag + " must be true or false.");
      if (input(flag) === "true") args.push("--" + flag);
    }
    for (const key of ["timeout", "protocol", "config", "badge", "baseline", "snapshot", "arch", "tool-tests", "junit", "fix-archive"]) {
      if (input(key)) args.push("--" + key + "=" + input(key));
    }
    for (const tool of (input("require-tools") ?? "").split(/[,\n]/)) {
      if (tool.trim()) args.push("--require-tool=" + tool.trim());
    }
    const options2 = await optionsFor(args);
    const view = presentation(options2.path);
    const report = await check(options2, view);
    console.log(terminal(view).format(report).replaceAll("##[", "# ["));
    if (input("annotations") !== "false") {
      for (const line of annotations(options2, report)) console.log(line);
    }
    const result2 = report.ok ? "pass" : "fail";
    const suite = report.toolTests;
    if (process.env.GITHUB_OUTPUT) await (0, import_promises10.appendFile)(
      process.env.GITHUB_OUTPUT,
      `result=${result2}
protocol=${report.protocol ?? ""}
tool-count=${report.tools?.length ?? ""}
` + (suite ? `tests-passed=${suite.passed}
tests-failed=${suite.failed}
tests-skipped=${suite.skipped}
tools-covered=${suite.covered}
` : "")
    );
    if (process.env.GITHUB_STEP_SUMMARY) {
      await (0, import_promises10.appendFile)(process.env.GITHUB_STEP_SUMMARY, actionSummary(view, report));
    }
    process.exitCode = report.ok ? 0 : 1;
  } catch (error) {
    console.error("MCP Compat: " + (error instanceof Problem ? explain(error) : "Invalid inputs or inaccessible runner output."));
    process.exitCode = 2;
  }
}
async function main(args) {
  if (args.includes("-h") || args.includes("--help")) return console.log(usage);
  if (args.includes("-v") || args.includes("--version")) return console.log(package_default.version);
  let options2;
  try {
    options2 = await optionsFor(args);
  } catch (error) {
    const message2 = error instanceof Problem ? explain(error) : "Invalid option. See --help.";
    if (args.includes("--json")) console.log(JSON.stringify({ ok: false, error: message2 }));
    else console.error("MCP Compat: " + message2);
    process.exitCode = 2;
    return;
  }
  const view = presentation(options2.path);
  const color = process.stdout.isTTY && process.env.TERM !== "dumb" && !("NO_COLOR" in process.env);
  const display = terminal(view, { color, live: options2.interactive });
  let report;
  try {
    report = await check(options2, view, options2.interactive ? display : void 0);
  } catch (error) {
    if (options2.json) {
      const result2 = { ok: false, error: explain(error) };
      if (error?.report) result2.report = error.report;
      console.log(JSON.stringify(result2));
    } else console.error(explain(error));
    process.exitCode = 2;
    return;
  }
  if (options2.report) {
    try {
      await (0, import_promises10.writeFile)(options2.report, htmlReport(view, report), { flag: "wx", mode: 384 });
    } catch (error) {
      const message2 = error.code === "EEXIST" ? "Report already exists. Choose a new filename." : "Could not write report. Check the directory and permissions.";
      if (options2.json) console.log(JSON.stringify({ ok: false, error: message2, report }));
      else console.error("MCP Compat: " + message2);
      process.exitCode = 2;
      return;
    }
  }
  if (options2.interactive) {
    display.finish(report);
    await inspectResult(view, report);
  } else {
    console.log(options2.json ? JSON.stringify(report, null, 2) : display.format(report));
  }
  process.exitCode = report.ok ? 0 : 1;
}
if (require.main === module) main(process.argv.slice(2));
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  runAction
});
