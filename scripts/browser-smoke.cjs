const { italianFor } = require("../test/fixtures");
const { chromium } = require("playwright");
const os = require("node:os");
const path = require("node:path");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    headless: true,
    args: ["--no-sandbox"],
  });
  const ownedServer = process.env.TEST_URL
    ? null
    : require("../server").createServer();
  if (ownedServer)
    await new Promise((resolve) =>
      ownedServer.server.listen(0, "127.0.0.1", resolve),
    );
  const testUrl =
    process.env.TEST_URL ||
    `http://127.0.0.1:${ownedServer.server.address().port}`;
  const pages = [],
    errors = [];
  try {
    for (let i = 0; i < 4; i++) {
      const ctx = await browser.newContext({
        viewport:
          i === 0 ? { width: 1440, height: 1000 } : { width: 390, height: 844 },
        isMobile: i !== 0,
        hasTouch: i !== 0,
      });
      const page = await ctx.newPage();
      pages.push(page);
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => {
        if (m.type() === "error") errors.push(m.text());
      });
      const target = new URL(testUrl);
      if (i === 2)
        target.searchParams.set(
          "room",
          (await pages[0].locator(".room-code").innerText()).toLowerCase(),
        );
      await page.goto(target.href);
      if (i === 2)
        assert.equal(await page.locator("#code").inputValue(), "SERATA01");
      await page.getByText("Online", { exact: true }).waitFor();
      if (i === 0) {
        await page.screenshot({
          path: path.join(os.tmpdir(), "babilon-home-desktop.png"),
          fullPage: true,
        });
      }
      if (i === 1)
        await page.screenshot({
          path: path.join(os.tmpdir(), "babilon-home-mobile.png"),
          fullPage: true,
        });
      await page.locator("#nickname").fill(`Browser ${i}`);
      if (i === 0) {
        await page.locator("#language-name").fill("Zàrak");
        await page.locator("#create-code").fill("AB C");
        assert.equal(
          await page
            .locator("#create-code")
            .evaluate((el) => el.checkValidity()),
          false,
        );
        await page.locator("#create-code").fill("serata01");
        assert.equal(
          await page.locator("#create-code").inputValue(),
          "SERATA01",
        );
        await page
          .getByRole("button", { name: "Riduci capienza", exact: true })
          .click();
        assert.equal(await page.locator("#capacity").inputValue(), "11");
        await page
          .getByRole("button", { name: "Aumenta capienza", exact: true })
          .click();
        assert.equal(await page.locator("#capacity").inputValue(), "12");
        await page.locator("#capacity").fill("5");
        assert.ok(
          (await page.locator("#capacity-preview").innerText()).includes(
            "4 giocatori riceveranno 5 vocaboli",
          ),
        );
        assert.ok(
          (await page.locator("#capacity-preview").innerText()).includes(
            "1 giocatore riceverà 4 vocaboli",
          ),
        );
        await page
          .getByRole("button", { name: "Crea una nuova lobby" })
          .click();
      } else {
        if (i === 1) {
          await page.locator("#language-name").fill("Seconda lingua");
          await page.locator("#create-code").fill("serata01");
          await page
            .getByRole("button", { name: "Crea una nuova lobby" })
            .click();
          await page
            .getByText(
              "Questo codice lobby è già utilizzato. Scegline un altro.",
              { exact: true },
            )
            .waitFor();
          assert.equal(await page.locator(".room-code").count(), 0);
          assert.equal(
            await page.locator("#create-code").inputValue(),
            "SERATA01",
          );
        }
        await page.locator("#tab-join").click();
        await page
          .locator("#code")
          .fill(
            (await pages[0].locator(".room-code").innerText()).toLowerCase(),
          );
        await page.locator("#join").click();
      }
      await page.locator(".room-code").waitFor();
      assert.equal(await page.locator(".room-code").innerText(), "SERATA01");
      if (i === 1) {
        await page
          .locator(".translate-form")
          .first()
          .locator('input[name="translation"]')
          .fill("Bozza da conservare");
        await page.locator('body > .bottom-nav [data-nav="lobby"]').click();
        await page.locator('body > .bottom-nav [data-nav="game"]').click();
        assert.equal(
          await page
            .locator(".translate-form")
            .first()
            .locator('input[name="translation"]')
            .inputValue(),
          "Bozza da conservare",
        );
        await page
          .locator(".translate-form")
          .first()
          .locator('input[name="translation"]')
          .fill("Vòce anticipo");
        const earlyForm = page.locator(".translate-form").first();
        const earlyItalian = earlyForm.locator('input[name="italian"]');
        if (await earlyItalian.count())
          await earlyItalian.fill(
            italianFor({ letter: await earlyForm.getAttribute("data-letter") }),
          );
        await earlyForm.locator("button").click();
        await page.waitForFunction(
          () => state.initialDone === 1 && state.phase === "lobby",
        );
      }
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
        false,
      );
    }
    // Remove a connected participant, reclaim the seat, and let them join afresh.
    for (const page of pages)
      await page.waitForFunction(
        () =>
          state.occupiedSeats === 4 &&
          state.capacity === 5 &&
          state.availableSeats === 1,
      );
    const removedId = await pages[0].evaluate(
      () => state.players.find((p) => p.name === "Browser 3").id,
    );
    await pages[0].locator(`.remove[data-player="${removedId}"]`).click();
    await pages[0].locator("#remove-player-confirm").click();
    await pages[3].locator("#nickname").waitFor();
    assert.equal(
      await pages[3].evaluate(() => localStorage.getItem("babilon-session")),
      null,
    );
    await pages[0].waitForFunction(
      () => state.occupiedSeats === 3 && state.availableSeats === 2,
    );
    await pages[3].locator("#nickname").fill("Browser 3");
    await pages[3].locator("#tab-join").click();
    await pages[3]
      .locator("#code")
      .fill(await pages[0].locator(".room-code").innerText());
    await pages[3].locator("#join").click();
    for (const page of pages)
      await page.waitForFunction(() => state?.occupiedSeats === 4);
    await pages[0].locator(".lobby-settings summary").click();
    await pages[0].locator("#lobby-capacity").fill("4");
    await pages[0].getByRole("button", { name: "Salva capienza" }).click();
    for (const page of pages)
      await page.waitForFunction(
        () => state.capacity === 4 && state.availableSeats === 0,
      );
    assert.equal(
      await pages[0]
        .getByRole("button", { name: "Riduci capienza", exact: true })
        .isDisabled(),
      true,
    );
    await pages[0].locator("#lobby-capacity").fill("3");
    assert.equal(
      await pages[0]
        .locator("#lobby-capacity")
        .evaluate((el) => el.checkValidity()),
      false,
    );
    await pages[0].locator("#lobby-capacity").fill("8");
    await pages[0].getByRole("button", { name: "Salva capienza" }).click();
    for (const page of pages)
      await page.waitForFunction(
        () => state.capacity === 8 && state.availableSeats === 4,
      );
    // The name is synchronized, then becomes immutable when the game starts.
    await pages[0].locator("#language-rename").fill("Mirtillese");
    await pages[0].getByRole("button", { name: "Salva nome" }).click();
    for (const page of pages)
      await page.waitForFunction(() => state?.languageName === "Mirtillese");
    assert.equal(await pages[1].locator("#rename-language").count(), 0);
    // Preferences are per browser, including across reloads.
    await pages[1].locator("#dict-open").click();
    await pages[1]
      .locator('#dictionary .dictionary-mode[data-order="language"]')
      .click();
    assert.equal(
      await pages[1].locator("#dict-left").innerText(),
      "Mirtillese",
    );
    await pages[1].locator("#dict-close").click();
    await pages[1].reload();
    await pages[1].locator(".room-code").waitFor();
    await pages[1].locator("#dict-open").click();
    assert.equal(
      await pages[1]
        .locator('#dictionary .dictionary-mode[data-order="language"]')
        .getAttribute("aria-pressed"),
      "true",
    );
    assert.equal(await pages[2].evaluate(() => dictionaryOrder), "italian");
    await pages[1].locator("#dict-close").click();
    await pages[0].getByRole("button", { name: "Conferma gruppo" }).click();
    await pages[0].getByText("Date voce al mondo.").waitFor();
    assert.equal(await pages[0].locator("#rename-language").count(), 0);
    for (const [i, page] of pages.entries()) {
      await page.getByText("Date voce al mondo.").waitFor();
      if (i === 1) {
        await page.waitForTimeout(260);
        await page.screenshot({
          path: path.join(os.tmpdir(), "babilon-words-mobile.png"),
          fullPage: true,
        });
      }
      assert.equal(await page.locator("#lobby-capacity").count(), 0);
      assert.equal(
        await page.locator(".translate-form").count(),
        i === 1 ? 5 : 6,
      );
      if (i === 0)
        assert.equal(
          await page
            .getByRole("button", { name: "Avvia partita", exact: true })
            .isDisabled(),
          true,
        );
      else
        assert.equal(
          await page
            .getByRole("button", { name: "Avvia partita", exact: true })
            .count(),
          0,
        );
      const forms = page.locator(".translate-form");
      while (await forms.count()) {
        const form = forms.first();
        const italianInput = form.locator('input[name="italian"]');
        if (await italianInput.count())
          await italianInput.fill(
            italianFor({ letter: await form.getAttribute("data-letter") }),
          );
        await form
          .locator('input[name="translation"]')
          .fill(`Vòce ${i} ${await forms.count()}`);
        await form.locator("button").click();
        await page.waitForTimeout(100);
      }
    }
    for (const page of pages) {
      await page.waitForFunction(() => state.phase === "ready");
      assert.equal(
        await page
          .getByRole("button", { name: "Genera parola", exact: true })
          .count(),
        0,
      );
    }
    await pages[0]
      .getByText(
        "La vostra lingua è completa. Il popolo è pronto per iniziare.",
        { exact: true },
      )
      .waitFor();
    assert.equal(
      await pages[0]
        .getByRole("button", { name: "Avvia partita", exact: true })
        .isEnabled(),
      true,
    );
    await pages[1]
      .getByText(
        "La lingua è stata creata. In attesa che l'organizzatore dia inizio alla partita.",
        { exact: true },
      )
      .waitFor();
    await pages[1].reload();
    await pages[1].waitForFunction(() => state?.phase === "ready");
    await pages[1].waitForTimeout(260);
    await pages[1].screenshot({
      path: path.join(os.tmpdir(), "babilon-ready-mobile.png"),
      fullPage: true,
    });
    await pages[2].locator("#ready-dictionary").click();
    assert.equal(
      await pages[2].locator("#dictionary-list .dict-row").count(),
      24,
    );
    await pages[0]
      .getByRole("button", { name: "Avvia partita", exact: true })
      .click();
    for (const page of pages) {
      await page.waitForFunction(
        () => state.phase === "priest" && state.turn === 0,
      );
      await page.locator("#reveal").waitFor({ state: "visible" });
      assert.ok(
        (await page.locator("#reveal").innerText()).includes("Mirtillese"),
      );
      assert.ok(
        (await page.locator("#reveal").innerText()).includes(
          "Il primo sacerdote",
        ),
      );
      assert.equal(await page.locator("dialog[open]").count(), 0);
    }
    assert.equal(
      (
        await Promise.all(
          pages.map((page) =>
            page
              .getByRole("button", { name: "Genera parola", exact: true })
              .count(),
          ),
        )
      ).reduce((a, b) => a + b),
      1,
    );
    async function checkDictionary(page, order) {
      assert.equal(await page.evaluate(() => dictionaryOrder), order);
      const expected = await page.evaluate(() =>
        dict
          .select(state.dictionary, dictionaryOrder)
          .map((d) => dict.cells(d, dictionaryOrder)),
      );
      const actual = await page
        .locator("#dictionary-list .dict-row")
        .evaluateAll((rows) =>
          rows.map((row) => [
            row.querySelector("span").textContent,
            row.querySelector("strong").textContent,
          ]),
        );
      assert.deepEqual(actual, expected);
    }
    await pages[1].locator("#dict-open").click();
    await checkDictionary(pages[1], "language");
    await pages[1].locator("#search").fill("VOCE");
    assert.equal(
      await pages[1].locator("#dictionary-list .dict-row").count(),
      24,
    );
    assert.ok(
      (await pages[1].locator("#dictionary-count").innerText()).includes(
        "24 vocaboli trovati",
      ),
    );
    await pages[1].locator("#search").fill("non esiste");
    assert.equal(
      await pages[1].locator("#dictionary-list .dict-row").count(),
      0,
    );
    await pages[1].locator("#search").fill("");
    for (const viewport of [
      { width: 320, height: 568 },
      { width: 390, height: 844 },
      { width: 430, height: 932 },
      { width: 768, height: 1024 },
      { width: 1440, height: 1000 },
    ]) {
      await pages[1].setViewportSize(viewport);
      const before = await pages[1]
        .locator(".dictionary-controls")
        .boundingBox();
      await pages[1].locator("#dictionary-list").evaluate((el) => {
        el.scrollTop = el.scrollHeight;
      });
      const after = await pages[1]
        .locator(".dictionary-controls")
        .boundingBox();
      assert.equal(before.y, after.y);
      assert.ok(
        (await pages[1].locator("#dictionary-list").boundingBox()).height >=
          100,
      );
      assert.equal(
        await pages[1].evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
        false,
      );
      const left = await pages[1].locator("#dict-left").boundingBox(),
        right = await pages[1].locator("#dict-right").boundingBox();
      assert.equal(left.y, right.y);
      assert.ok(left.x + left.width <= right.x);
    }
    await pages[1].screenshot({
      path: path.join(os.tmpdir(), "babilon-dictionary-mobile.png"),
      fullPage: false,
    });
    await pages[1]
      .locator('#dictionary .dialog-navigation [data-nav="rules"]')
      .click();
    assert.equal(
      await pages[1].locator("#rules").evaluate((el) => el.open),
      true,
    );
    await pages[1]
      .locator('#rules .dialog-navigation [data-nav="dictionary"]')
      .click();
    assert.equal(
      await pages[1].locator("#dictionary").evaluate((el) => el.open),
      true,
    );
    assert.equal(await pages[1].evaluate(() => dictionaryOrder), "language");
    await pages[1].setViewportSize({ width: 390, height: 844 });
    await pages[1].locator("#dict-close").click();
    for (let turn = 0; turn < 6; turn++) {
      for (const page of pages)
        await page.getByText("La voce del sacerdote.").waitFor();
      let priest;
      for (const page of pages)
        if (
          await page
            .getByRole("button", { name: "Genera parola", exact: true })
            .count()
        )
          priest = page;
      assert.ok(priest);
      const level = ["easy", "normal", "hard"][turn % 3];
      await priest
        .locator(`input[name="difficulty"][value="${level}"]`)
        .locator("..")
        .click();
      await priest
        .getByRole("button", { name: "Genera parola", exact: true })
        .click();
      await priest.waitForFunction(
        (level) => state.difficulty === level,
        level,
      );
      await priest.locator(".secret").waitFor();
      if (turn === 0) {
        await priest.locator("#reveal").waitFor({ state: "hidden" });
        await priest.screenshot({
          path: path.join(os.tmpdir(), "babilon-secret-card.png"),
          fullPage: true,
        });
      }
      const winner = pages.find((p) => p !== priest);
      for (const page of pages.filter((p) => p !== priest))
        assert.equal(await page.locator(".secret").count(), 0);
      await winner
        .getByRole("button", { name: "Ho indovinato io", exact: true })
        .click();
      await priest.locator('.judge[data-accept="true"]').click();
      await winner.locator("#baptism-word").fill(`Rito ${turn}`);
      await winner
        .getByRole("button", { name: "Celebra il battesimo" })
        .click();
      if (turn === 0) {
        await pages[1].getByText("La lingua cresce.").waitFor();
        await pages[1].locator("#dict-open").click();
      }
      for (const [i, page] of pages.entries()) {
        await page.getByText("La lingua cresce.").waitFor();
        if (turn === 0 && i === 1) {
          await pages[1].waitForFunction(() => state.dictionary.length === 26);
          await checkDictionary(pages[1], "language");
          await pages[1].locator("#dict-close").click();
        }
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth > innerWidth,
          ),
          false,
        );
        if (i === 0) {
          await page.locator("#expand-italian").fill(`Invenzione ${turn}`);
          await page.locator("#expand-translation").fill(`Dono ${turn}`);
          await page.getByRole("button", { name: "Salva vocabolo" }).click();
        } else
          await page
            .getByRole("button", { name: "Salta questo contributo" })
            .click();
      }
    }
    for (const page of pages)
      await page.waitForFunction(
        () => state.phase === "priest" && state.turn === 6,
      );
    await pages[0].locator("#finish-game").click();
    await pages[0].locator("#finish-game-cancel").click();
    await pages[0].locator("#finish-game").click();
    await pages[0].locator("#finish-game-confirm").click();
    for (const page of pages) {
      await page.getByText("AVETE CREATO").waitFor();
      assert.equal(await page.locator(".game-shell .dict-row").count(), 36);
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
        false,
      );
    }
    await pages[0].locator("#reveal").waitFor({ state: "hidden" });
    await pages[0].screenshot({
      path: path.join(os.tmpdir(), "babilon-finale.png"),
      fullPage: true,
    });
    await pages[1].locator("#dict-open").click();
    await pages[1].locator("#search").fill("Rito 3");
    assert.equal(
      await pages[1].locator("#dictionary-list .dict-row").count(),
      1,
    );
    await pages[1].locator("#dict-close").click();
    const downloaded = pages[0].waitForEvent("download");
    await pages[0].getByRole("button", { name: "Esporta PDF" }).click();
    assert.ok((await downloaded).suggestedFilename().endsWith(".pdf"));
    await pages[0].reload();
    await pages[0].getByText("AVETE CREATO").waitFor();
    assert.equal(await pages[0].locator(".game-shell .dict-row").count(), 36);
    assert.equal(await pages[1].evaluate(() => dictionaryOrder), "language");
    // Export in both directions from the current personal preference.
    await pages[0]
      .locator('.game-shell .dictionary-mode[data-order="language"]')
      .click();
    const secondDownload = pages[0].waitForEvent("download");
    await pages[0]
      .getByRole("button", { name: "Esporta CSV", exact: true })
      .click();
    assert.ok(
      (await secondDownload)
        .suggestedFilename()
        .includes("Mirtillese-language"),
    );
    await pages[0].reload();
    await pages[0].getByText("AVETE CREATO").waitFor();
    assert.equal(await pages[0].evaluate(() => dictionaryOrder), "language");
    const twin = await pages[0].context().newPage();
    await twin.goto(testUrl);
    await twin.getByText("AVETE CREATO").waitFor();
    await pages[0].locator("#close-room").click();
    await pages[0].locator("#close-room-cancel").click();
    assert.ok(await pages[0].locator(".finished-title").count());
    await pages[0].locator("#close-room").click();
    await pages[0].locator("#close-room-confirm").click();
    for (const page of [...pages, twin]) {
      await page.locator("#nickname").waitFor();
      assert.equal(
        await page.evaluate(() => localStorage.getItem("babilon-session")),
        null,
      );
      assert.equal(await page.locator("dialog[open]").count(), 0);
    }
    await twin.close();
    // A maximum-length name must still leave a usable list on a small phone.
    await pages[1].locator("#nickname").fill("Nuovo popolo");
    await pages[1].locator("#language-name").fill("Mirtillese".repeat(4));
    await pages[1].locator("#create-code").fill("abcdefghij1234567890");
    await pages[1]
      .getByRole("button", { name: "Crea una nuova lobby" })
      .click();
    await pages[1].locator("#dict-open").click();
    await pages[1].setViewportSize({ width: 320, height: 568 });
    assert.equal(
      await pages[1].evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    assert.ok(
      (await pages[1].locator("#dictionary-list").boundingBox()).height >= 80,
    );
    await pages[1].locator("#dict-close").click();
    await pages[1].locator("#close-room").click();
    await pages[1].locator("#close-room-confirm").click();
    await pages[1].locator("#nickname").waitFor();
    await pages[1].emulateMedia({ reducedMotion: "reduce" });
    assert.equal(
      await pages[1]
        .locator(".home")
        .evaluate((el) => getComputedStyle(el).animationName),
      "none",
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS: 4 browser isolati, tutte le fasi, nome sincronizzato, preferenze individuali, ricerca senza accenti, mobile 320/390/430px, tablet e desktop, navigazione nei dialoghi e movimento ridotto, selettore e anteprima capienza, rimozione, 24 vocaboli con lobby non piena, codice personalizzato, scelta dei vocaboli per iniziale all’ingresso, tre difficoltà, attesa lingua completa e avvio manuale, sei turni senza limite, export, refresh e chiusura per tutti.",
    );
  } finally {
    await browser.close();
    if (ownedServer) await ownedServer.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
