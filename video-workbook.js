(() => {
  const spreadsheet = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const packageRelationships = "http://schemas.openxmlformats.org/package/2006/relationships";
  const officeRelationships = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const spreadsheetType = "application/vnd.openxmlformats-officedocument.spreadsheetml";
  const escape = (value) => String(value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

  const textCell = (address, text, style) =>
    `<c r="${address}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${escape(text)}</t></is></c>`;
  const relationship = (id, kind, target, external = "") =>
    `<Relationship Id="${id}" Type="${officeRelationships}/${kind}" Target="${escape(target)}"${external}/>`;
  const relationships = (items) => `<Relationships xmlns="${packageRelationships}">${items.join("")}</Relationships>`;

  function videoWorkbook(entries) {
    const header = ["Sr#", "Video title", "Final URL", "Issue"].map((label, index) =>
      textCell(`${"ABCD"[index]}1`, label, 1)).join("");
    const rows = entries.map(({ title, url, issue }, index) => {
      const row = index + 2;
      const linkCell = url ? textCell(`C${row}`, url, 2) : "";
      const issueCell = issue ? textCell(`D${row}`, issue, 3) : "";
      const height = issue ? ' ht="30" customHeight="1"' : "";
      return `<row r="${row}"${height}><c r="A${row}"><v>${index + 1}</v></c>${textCell(`B${row}`, title, 0)}${linkCell}${issueCell}</row>`;
    });
    const range = `A1:D${entries.length + 1}`;
    const links = entries.flatMap(({ url }, index) => url ? [{ url, row: index + 2, id: `rId${index + 1}` }] : []);
    const hyperlinks = links.map(({ row, id }) => `<hyperlink ref="C${row}" r:id="${id}"/>`).join("");
    const sheet = `<worksheet xmlns="${spreadsheet}" xmlns:r="${officeRelationships}">
      <dimension ref="${range}"/>
      <sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>
      <selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>
      <sheetFormatPr defaultRowHeight="15"/>
      <cols><col min="1" max="1" width="8" customWidth="1"/><col min="2" max="2" width="52" customWidth="1"/>
      <col min="3" max="3" width="108" customWidth="1"/><col min="4" max="4" width="68" customWidth="1"/></cols>
      <sheetData><row r="1">${header}</row>${rows.join("")}</sheetData>
      <autoFilter ref="${range}"/>${hyperlinks ? `<hyperlinks>${hyperlinks}</hyperlinks>` : ""}
    </worksheet>`;
    const styles = `<styleSheet xmlns="${spreadsheet}">
      <fonts count="3"><font><sz val="10"/><name val="Helvetica Neue"/></font>
      <font><b/><sz val="10"/><name val="Helvetica Neue"/></font>
      <font><u/><sz val="10"/><color rgb="FF0563C1"/><name val="Helvetica Neue"/></font></fonts>
      <fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
      <fill><patternFill patternType="solid"><fgColor rgb="FFF2F2F2"/><bgColor indexed="64"/></patternFill></fill></fills>
      <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
      <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
      <cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center"/></xf>
      <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
      <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>
      <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf></cellXfs>
      <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
    </styleSheet>`;

    const parts = {
      "[Content_Types].xml": `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
        <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
        <Default Extension="xml" ContentType="application/xml"/>
        <Override PartName="/xl/workbook.xml" ContentType="${spreadsheetType}.sheet.main+xml"/>
        <Override PartName="/xl/worksheets/sheet1.xml" ContentType="${spreadsheetType}.worksheet+xml"/>
        <Override PartName="/xl/styles.xml" ContentType="${spreadsheetType}.styles+xml"/></Types>`,
      "_rels/.rels": relationships([relationship("rId1", "officeDocument", "xl/workbook.xml")]),
      "xl/workbook.xml": `<workbook xmlns="${spreadsheet}" xmlns:r="${officeRelationships}"><bookViews><workbookView/></bookViews>
        <sheets><sheet name="Videos" sheetId="1" r:id="rId1"/></sheets><calcPr calcMode="autoNoTable" iterate="1" iterateCount="100" iterateDelta="0.001"/></workbook>`,
      "xl/_rels/workbook.xml.rels": relationships([
        relationship("rId1", "worksheet", "worksheets/sheet1.xml"), relationship("rId2", "styles", "styles.xml")
      ]),
      "xl/worksheets/sheet1.xml": sheet,
      "xl/styles.xml": styles
    };
    if (links.length) {
      parts["xl/worksheets/_rels/sheet1.xml.rels"] = relationships(links.map(({ url, id }) =>
        relationship(id, "hyperlink", url, ' TargetMode="External"')));
    }

    return zipFiles(Object.entries(parts).map(([name, text]) => ({ name, text })), `${spreadsheetType}.sheet`);
  }

  globalThis.videoWorkbook = videoWorkbook;
})();
