# IBM i: RDi Colors

Color your IBM i sources in VS Code **the way the IBM Rational Developer for i (RDi) editor does**. Comes with two dark color themes: **Dark Modern RDi**, with the bright RDi colors on top of VS Code's Dark Modern theme, and **Dark Dimmed RDi**, with softer colors based on GitHub's Dark Dimmed palette. And two light ones with a dark editor, closer to how RDi looks: **Light Modern RDi Dark** and **Light Modern RDi Dimmed**.

*[Leer en español](#español)*

## Screenshots

**Dark Dimmed RDi (SQLRPGLE, free format)**

![Dark Dimmed RDi theme with SQLRPGLE](images/screenshot-sqlrpgle-dimmed.png)

**RPGLE, fixed format**

![RPGLE fixed format](images/screenshot-rpgle.png)

**SQLRPGLE, free format**

![SQLRPGLE free format](images/screenshot-sqlrpgle.png)

**Display file (DSPF)**

![Display file](images/screenshot-dspf.png)

**Physical file (PF)**

![Physical file](images/screenshot-pf.png)

**RPG III (RPG/400)**

![RPG III](images/screenshot-rpg.png)

**CL**

![CL](images/screenshot-cl.png)

All screenshots except the first one use the **Dark Modern RDi** theme. They are all taken from the sample sources in the `samples` folder of the repository.

## Features

- **Four color themes** with RDi colors for IBM i sources:
  - **`Dark Modern RDi`**: VS Code's Dark Modern theme with the bright RDi colors. Every other language looks exactly as in Dark Modern.
  - **`Dark Dimmed RDi`**: a gray-blue background (`#22272E`) and the same RDi color scheme in softer tones, based on GitHub's Dark Dimmed palette. Easier on the eyes in long sessions. Other languages get GitHub Dark Dimmed style colors.
  - **`Light Modern RDi Dark`** and **`Light Modern RDi Dimmed`**: a light window with a dark editor, as in RDi. The side bar, tabs, panels and status bar look as in VS Code's Light Modern theme, and the editor as in Dark Modern RDi or Dark Dimmed RDi, with the same colors for every language. The active tab and the breadcrumbs stay light, and hovers, find and suggestions are dark with light text, like the editor. See the known limitations.
- **Claude Code panel with the light themes:** with Light Modern RDi Dark or Dimmed, the Claude Code panel would draw code blocks, tool calls and diffs on the dark editor background with dark text. While one of these themes is active, the extension adds a few lines of CSS to the installed Claude Code extension so that its panel uses light code blocks. They are added again after each Claude Code update and taken away with any other theme or when this extension is uninstalled. It takes effect after reloading the window (the extension offers to do it). Turn it off with `ibmiRdiColors.claudeCodeLightPanel`.
- **Code for IBM i pages with the light themes:** in the same way, the pages of Code for IBM i (Connection Settings, the login form, the job log...) are white with Light Modern RDi Dark or Dimmed, so the option names can be read. Turn it off with `ibmiRdiColors.codeForIbmiLightPages`.
- **Column-aware coloring rules** that complement the grammars of the *IBM i Languages* extension, so that things RDi colors differently are told apart:
  - **DDS (PF, LF, DSPF, PRTF):** record and field names, conditioning indicators (the `N` apart from the number), values inside keywords, the `A` on comment lines.
  - **RPGLE / SQLRPGLE free format:** flow control opcodes (`if`, `dow`, `exsr`...) apart from the rest, the whole `exec sql ... ;` block, parentheses and semicolons.
  - **RPGLE fixed format:** factor 1, factor 2, result field, length and indicators of C specs; extended factor 2 (`IF`, `EVAL`...); D, F, H and O specs.
  - **RPG III (RPG/400):** the same C spec columns, plus F and I specs and `/COPY`.
  - **CL:** programming commands (underlined), `%SST`-style built-ins, operators, nested commands (`THEN(GOTO ...)`, `CMD(CALL ...)`), labels.
- Turns off bracket pair colorization for these languages, so parentheses get the RDi color.
- **Free cursor beyond the end of the line**, as in RDi (optional, off by default). See below.
- **Record formats in the breadcrumbs, Outline and sticky scroll** for DDS (PF, LF, DSPF, PRTF): the breadcrumbs above the editor show the record format and field the cursor is in, the Outline view lists each record format with its fields and keys (with length, type, usage and line/position), and `Ctrl+Shift+O` jumps to any of them.
- **RDi Outline view** for RPG sources (RPGLE, SQLRPGLE, RPG III). See below.

## RDi Outline view

A view in the Explorer, **RDi Outline**, that shows the RPG source in the active editor grouped as the Outline view of RDi does:

- **Global definitions:** files, data structures (with their subfields), fields (also those defined in calculation specs with a length), constants, prototypes, indicators (with every line that uses them), key lists and parameter lists (with their key fields and parameters).
- **Main procedure:** parameters (`*ENTRY PLIST` or the main procedure interface) and subroutines. Each subroutine lists the subroutines it calls (`EXSR`, `CASxx`).
- **Procedures:** each one with its parameters and subroutines.

It reads free and fixed format RPGLE and RPG III. Click an item to go to its line. The view selects the subroutine or procedure the cursor is in, and you can type in it to filter. The buttons in its title sort by name (as RDi, the default) or by position in the source, and collapse everything. You can drag the view to the secondary side bar to keep it in sight. Its texts are in Spanish when VS Code is in Spanish.

| Setting | Default | Description |
|---|---|---|
| `ibmiRdiColors.rpgOutline.sortByName` | `true` | Sort by name; off, in the order of the source. |

## Free cursor beyond the end of the line

In RDi you can click anywhere in a line, also past its last character. VS Code puts the cursor at the end of the text instead. With the free cursor turned on:

- **Click past the end of a line** and the cursor goes to the column you clicked.
- **Up and Down arrow keys** keep the column when the next line is shorter.
- **Ctrl+Alt+Up / Ctrl+Alt+Down** (add a cursor above or below, to type on several lines at once) keep the column too, also on shorter lines.
- The Right arrow key works as usual: at the end of the line it goes to the next line.

It works in DDS, RPGLE/SQLRPGLE, RPG III and CL sources, with any color theme.

**Turning it on and off:** click the **Free cursor** item in the status bar (shown only for these languages), or run *IBM i RDi Colors: Toggle Free Cursor Beyond End of Line* from the Command Palette. It is off until you turn it on.

**How it works:** VS Code cannot put the cursor beyond the end of a line, so the line is filled with blanks up to the column. When you leave the line without typing after them, the blanks are taken away again: the line stays as it was, and a file without changes is clean again. While you are on the line the file shows as modified.

**Settings**

| Setting | Default | Description |
|---|---|---|
| `ibmiRdiColors.virtualSpace.maxColumn` | `100` | Last column you can reach beyond the end of a line. |
| `ibmiRdiColors.virtualSpace.languages` | DDS, RPG, RPGLE and CL language ids | Languages in which the free cursor works. |

**Requirements and side effects**

- It finds the column under the mouse with invisible inlay hints, so `editor.inlayHints.enabled` must be on.
- VS Code draws at most 43 characters of inlay hints per line by default, so you could only click 43 columns past the end of a line. When you turn the free cursor on, it offers to set `editor.inlayHints.maximumLength` to `0` (no limit) for these languages.
- The RDi themes draw inlay hints without a background. With other themes you may see gray bands to the right of the lines; to hide them, add this to your user settings. In both cases inlay hints of other extensions are also shown without their background box.

  ```json
  "workbench.colorCustomizations": {
    "editorInlayHint.background": "#00000000"
  }
  ```

## Requirements

- The [IBM i Languages](https://marketplace.visualstudio.com/items?itemName=barrettotte.ibmi-languages) extension (`barrettotte.ibmi-languages`). It is installed automatically as a dependency.

## Usage

1. Install the extension.
2. Press `Ctrl+K Ctrl+T` (or run *Preferences: Color Theme*) and pick **Dark Modern RDi** or **Dark Dimmed RDi**, or for a light window **Light Modern RDi Dark** or **Light Modern RDi Dimmed**.

## Main colors

The light themes use the colors of their editor: Light Modern RDi Dark those of Dark Modern RDi, and Light Modern RDi Dimmed those of Dark Dimmed RDi.

| Element | Dark Modern RDi | Dark Dimmed RDi |
|---|---|---|
| Comments | salmon `#FFADAD` | `#FF938A` |
| Specification letter, DDS names, opcodes | cyan `#2EFFFF` / light cyan `#ADFFFF` | `#6CB6FF` / `#96D0FF` |
| RPGLE control opcodes (in RPG III all opcodes are cyan), DDS keywords, RPG operators | green `#ADFFAD` | `#8DDB8C` |
| Lengths, numbers, `%xxx` built-ins | yellow `#FFFF2E` | `#C69026` |
| Literals, data types | pink `#FFADFF` | `#FC8DC7` |
| Indicators | bright green `#2EFF2E` | `#57AB5A` |
| File name (F specs), name (D specs), `*inxx` indicators in RPGLE expressions | white `#FFFFFF` | `#CDD9E5` |
| Special values `*xxx` | lilac `#ADADFF` (RPG) / green (CL, DDS) | `#DCBDFB` / green |
| Factor 1 and result field (fixed RPGLE) | grey `#ADADAD` | `#909DAB` |

## Known limitations

- Light Modern RDi Dark and Light Modern RDi Dimmed: VS Code has a single editor background, and it is also used by the views of other extensions that open as tabs in the editor area or draw web content (webviews). Some of them assume a light background in a light theme, so they may show dark text on the dark editor background, or the editor's light text on a light background. This depends on each extension, not on the theme. For the Claude Code panel the extension applies a fix (see Features).
- Column-based coloring assumes the standard layout of each specification. A source with shifted columns is colored wrongly, just as in RDi.
- Free cursor: the cursor first shows for a moment at the end of the text and then moves to the column you clicked. Lines with tab characters are left out.
- A few rarely used items have not been compared with RDi yet and keep a provisional color (blue `#569CD6` in Dark Modern RDi, orange `#F69D50` in Dark Dimmed RDi): the EQ indicator of C specs and RPGLE I and P specs.

## Building the themes

The theme files in `themes/*-rdi-color-theme.json` are generated, so do not edit them by hand. The coloring rules are in `src/rdi-rules.json`, where each rule names a color slot (`cyan`, `salmon`...), and `src/variants.json` gives each theme its color for every slot. The light themes take the window colors of VS Code's Light Modern theme (copied in `src/vscode-themes`) and the editor and token colors of a dark theme (`uiFrom` and `editorFrom` in `src/variants.json`). After changing either file, regenerate the themes with:

```
powershell -ExecutionPolicy Bypass -File scripts/build-themes.ps1
```

Add `-Check` to only verify that the themes are up to date, without writing anything.

## Credits

- Dark Modern RDi is based on the Dark Modern theme of Visual Studio Code (© Microsoft Corporation, MIT license). The light themes take their window colors from its Light Modern theme. See `ThirdPartyNotices.txt`.
- Dark Dimmed RDi uses colors from GitHub's Primer *dark dimmed* palette (© GitHub Inc., MIT license). See `ThirdPartyNotices.txt`.
- Uses the grammars of [IBM i Languages](https://github.com/barrettotte/vscode-ibmi-languages) by Barrett Otte.
- Not affiliated with or endorsed by IBM. *IBM i* and *Rational Developer for i* are trademarks of IBM.

---

## Español

Colorea los fuentes del IBM i en VS Code **como el editor de IBM Rational Developer for i (RDi)**. Las capturas de arriba muestran el resultado con los fuentes de ejemplo de la carpeta `samples`: la primera con el tema Dark Dimmed RDi y las demás con Dark Modern RDi. También hay dos temas claros con el editor oscuro, más parecidos a RDi.

**Qué incluye**

- **Cuatro temas de color** con los colores de RDi para los fuentes del IBM i:
  - **`Dark Modern RDi`**: el tema Dark Modern de VS Code con los colores vivos de RDi. El resto de lenguajes se ven igual que en Dark Modern.
  - **`Dark Dimmed RDi`**: fondo gris azulado (`#22272E`) y el mismo esquema de colores de RDi en tonos más suaves, basado en la paleta Dark Dimmed de GitHub. Cansa menos la vista en sesiones largas. El resto de lenguajes usan colores al estilo de GitHub Dark Dimmed.
  - **`Light Modern RDi Dark`** y **`Light Modern RDi Dimmed`**: ventana clara con el editor oscuro, como en RDi. La barra lateral, las pestañas, los paneles y la barra de estado se ven como en el tema Light Modern de VS Code, y el editor como en Dark Modern RDi o en Dark Dimmed RDi, con los mismos colores para todos los lenguajes. La pestaña activa y el camino de migas siguen claros, y los bocadillos, la búsqueda y las sugerencias salen oscuros con texto claro, como el editor.
- **Panel de Claude Code con los temas claros:** con Light Modern RDi Dark o Dimmed, el panel de Claude Code pintaría los bloques de código, los comandos y los cambios sobre el fondo oscuro del editor con texto oscuro. Mientras uno de esos temas está activo, la extensión añade unas líneas de CSS a la extensión Claude Code instalada para que su panel use bloques claros. Se vuelven a añadir tras cada actualización de Claude Code y se quitan con cualquier otro tema o al desinstalar esta extensión. Se aplica al recargar la ventana (la extensión lo ofrece). Se desactiva con `ibmiRdiColors.claudeCodeLightPanel`.
- **Pantallas de Code for IBM i con los temas claros:** del mismo modo, las pantallas de Code for IBM i (Connection Settings, la de conectarse, el joblog...) salen en blanco con Light Modern RDi Dark o Dimmed, para que se lean los nombres de las opciones. Se desactiva con `ibmiRdiColors.codeForIbmiLightPages`.
- **Reglas de coloreado por columnas** que completan las gramáticas de *IBM i Languages*, para DDS (PF, LF, DSPF, PRTF), RPGLE/SQLRPGLE en free y en formato fijo, RPG III y CL.
- Desactiva el coloreado de paréntesis por parejas en estos lenguajes, para que salgan del color de RDi.
- **Cursor libre más allá del final de la línea**, como en RDi (opcional, desactivado de entrada).
- **Formatos de registro en el camino de migas, el Esquema y el scroll fijo** para DDS (PF, LF, DSPF, PRTF): arriba del editor se ve el formato y el campo en el que está el cursor, el panel Esquema lista cada formato con sus campos y claves (longitud, tipo, uso y línea/posición) y `Ctrl+Shift+O` salta a cualquiera de ellos.
- **Vista Esquema RDi** para fuentes RPG (RPGLE, SQLRPGLE y RPG III): en el Explorador, el fuente agrupado como en el Esquema de RDi. *Definiciones globales* (archivos, estructuras de datos con sus subcampos, campos, también los definidos en las C con longitud, constantes, prototipos, indicadores con cada línea en que se usan, listas de claves y de parámetros), *Procedimiento principal* (parámetros y subrutinas, cada una con las subrutinas a las que llama) y *Procedimientos*. Al pinchar un elemento va a su línea, se marca la subrutina en la que está el cursor, se puede filtrar escribiendo y se ordena por nombre, como RDi, o por posición (`ibmiRdiColors.rpgOutline.sortByName`).

**Cursor libre:** se activa y desactiva con **Free cursor** en la barra de estado o con el comando *IBM i RDi Colors: Toggle Free Cursor Beyond End of Line*. Con él activo:

- Al pinchar más allá del final de una línea, el cursor va a la columna pulsada.
- Las flechas arriba y abajo mantienen la columna aunque la línea siguiente sea más corta.
- **Ctrl+Alt+flecha arriba / abajo** (añadir un cursor encima o debajo, para escribir en varias líneas a la vez) también mantienen la columna en las líneas más cortas.
- La flecha a la derecha funciona como siempre.

VS Code no permite el cursor más allá del final, así que la línea se rellena con blancos hasta esa columna. Al salir de la línea sin escribir detrás, se quitan y el fichero queda como estaba. Funciona con cualquier tema. Necesita las pistas de texto (inlay hints) activadas y, para llegar a todas las columnas, `editor.inlayHints.maximumLength` a `0` (lo ofrece al activarlo). Los temas RDi dibujan esas pistas sin fondo. Con otros temas, para no ver bandas grises, añade a tus ajustes `"workbench.colorCustomizations": { "editorInlayHint.background": "#00000000" }`. La columna máxima (`ibmiRdiColors.virtualSpace.maxColumn`, 100) y los lenguajes (`ibmiRdiColors.virtualSpace.languages`) se pueden cambiar.

**Requisitos:** la extensión [IBM i Languages](https://marketplace.visualstudio.com/items?itemName=barrettotte.ibmi-languages), que se instala sola como dependencia.

**Cómo se usa:** instala la extensión, pulsa `Ctrl+K Ctrl+T` (o *Preferencias: Tema de color*) y elige **Dark Modern RDi** o **Dark Dimmed RDi**, o para tener la ventana clara **Light Modern RDi Dark** o **Light Modern RDi Dimmed**.

**Limitaciones:** con los temas claros, VS Code tiene un solo fondo de editor y también lo usan las vistas de otras extensiones que se abren como pestañas o que muestran contenido web (webviews); algunas suponen fondo claro con un tema claro y pueden salir con texto oscuro sobre el fondo oscuro, o con el texto claro del editor sobre fondo claro (depende de cada extensión, no del tema; para el panel de Claude Code la extensión aplica un arreglo); el coloreado por columnas supone el formato estándar de cada especificación; el indicador EQ de las especificaciones C y las especificaciones I y P de RPGLE aún no se han comparado con RDi y llevan un color provisional.

**Cómo se generan los temas:** los ficheros `themes/*-rdi-color-theme.json` se generan, no se editan a mano. Las reglas están en `src/rdi-rules.json` y los colores de cada tema en `src/variants.json` (los temas claros toman los colores de la ventana de Light Modern, copiado en `src/vscode-themes`, y los del editor de un tema oscuro); después de cambiarlos se regeneran con `powershell -ExecutionPolicy Bypass -File scripts/build-themes.ps1` (con `-Check` solo comprueba que estén al día).

No está afiliado ni respaldado por IBM. *IBM i* y *Rational Developer for i* son marcas de IBM.
