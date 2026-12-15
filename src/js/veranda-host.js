/**
 * Scroll driver for a page that embeds the Veranda VIVERSE world.
 *
 * The world fills the iframe. This page owns the scrollbar. The track height
 * is how long the story takes. 280vh matches the current demo.
 *
 *   <section id="veranda-scrub" class="veranda-scrub">
 *     <div class="veranda-scrub__sticky">
 *       <iframe id="veranda-frame" class="veranda-scrub__frame"
 *         src="https://www.viverse.com/8umCZFp?full3d=&transparent"
 *         title="Veranda" allow="fullscreen; autoplay; xr-spatial-tracking"
 *         allowfullscreen></iframe>
 *     </div>
 *   </section>
 *   <script src="veranda-host.js"></script>
 *   <script>
 *     VerandaHost.attach({
 *       track: document.querySelector("#veranda-scrub"),
 *       iframe: document.querySelector("#veranda-frame"),
 *     });
 *   </script>
 *
 * Messages this sends into the iframe:
 *   { type: "3dec-ready-ack" }
 *   { type: "3dec-scrub", progress: 0..1 }
 *   { type: "3dec-annotation", id, active, title?, body? }   // optional override
 *   { type: "3dec-annotations", active: string[] }           // optional override
 *   { type: "3dec-annotations", mode: "progress" }           // back to ranges
 *
 * Messages it listens for:
 *   3dec-ready, 3dec-request-scroll, 3dec-wheel, 3dec-annotation-state
 */
(function (global) {
  function progressFor(track) {
    var length = Math.max(track.offsetHeight - window.innerHeight, 1);
    var scrolled = Math.min(Math.max(-track.getBoundingClientRect().top, 0), length);
    return scrolled / length;
  }

  function postTo(target, payload) {
    if (!target) return;
    try {
      target.postMessage(payload, "*");
    } catch (error) {
      // A detached frame can reject the post.
    }
  }

  function attach(options) {
    var track = options && options.track;
    var iframe = options && options.iframe;
    if (!track || !iframe) {
      throw new Error("VerandaHost.attach requires track and iframe");
    }

    var ready = null;
    var lastProgress = -1;
    // VIVERSE nests the world in its own frame. Scrub messages have to go to
    // that inner window, not only the outer viverse.com iframe.
    var worldWindow = null;

    function deliver(payload) {
      postTo(worldWindow, payload);
      if (iframe.contentWindow && iframe.contentWindow !== worldWindow) {
        postTo(iframe.contentWindow, payload);
      }
    }

    function publish(force) {
      var progress = progressFor(track);
      if (!force && Math.abs(progress - lastProgress) < 0.0005) return;
      lastProgress = progress;
      deliver({ type: "3dec-scrub", progress: progress });
      if (options.onProgress) options.onProgress(progress);
    }

    function rememberWorld(event) {
      if (event.source && event.source !== window) worldWindow = event.source;
    }

    function onMessage(event) {
      var data = event.data;
      if (!data) return;
      if (typeof data === "string") {
        try {
          data = JSON.parse(data);
        } catch (error) {
          return;
        }
      }
      if (!data || typeof data.type !== "string") return;
      if (data.type.indexOf("3dec-") === 0) rememberWorld(event);

      if (data.type === "3dec-ready") {
        ready = data;
        postTo(event.source, { type: "3dec-ready-ack" });
        publish(true);
        if (options.onReady) options.onReady(data);
        return;
      }

      if (data.type === "3dec-request-scroll") {
        publish(true);
        return;
      }

      if (data.type === "3dec-wheel" && typeof data.deltaY === "number") {
        window.scrollBy(0, data.deltaY);
        publish(true);
        return;
      }

      if (data.type === "3dec-annotation-state" && options.onAnnotations) {
        options.onAnnotations(Array.isArray(data.active) ? data.active : []);
      }
    }

    function onScroll() {
      publish(false);
    }

    window.addEventListener("message", onMessage);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    iframe.addEventListener("load", function () {
      lastProgress = -1;
      publish(true);
    });
    publish(true);

    return {
      getProgress: function () {
        return lastProgress < 0 ? 0 : lastProgress;
      },
      getReady: function () {
        return ready;
      },
      setAnnotation: function (id, active, detail) {
        var payload = { type: "3dec-annotation", id: id };
        if (active === undefined) payload.active = true;
        else payload.active = active;
        if (detail && detail.title) payload.title = detail.title;
        if (detail && detail.body) payload.body = detail.body;
        deliver(payload);
      },
      setAnnotations: function (active) {
        if (active === "progress" || active == null) {
          deliver({ type: "3dec-annotations", mode: "progress" });
          return;
        }
        deliver({ type: "3dec-annotations", active: active });
      },
      dispose: function () {
        window.removeEventListener("message", onMessage);
        window.removeEventListener("scroll", onScroll);
        window.removeEventListener("resize", onScroll);
      },
    };
  }

  global.VerandaHost = {
    attach: attach,
  };
})(window);
