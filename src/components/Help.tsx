import { Icon } from './Icons';

export function Help({ onClose }: { onClose: () => void }) {
  return (
    <div className="page help">
      <header className="page-top">
        <button className="icon-btn" onClick={onClose} aria-label="Volver">
          <Icon name="back" />
        </button>
        <h1>Ayuda</h1>
      </header>

      <section>
        <h2>Qué hace</h2>
        <p>
          Chapter Player reproduce archivos de audio y vídeo de tu dispositivo, muestra sus capítulos y siempre sigue donde lo dejaste.
          No se sube nada: los archivos se quedan en tu dispositivo y la app funciona sin internet después de la primera visita.
        </p>
      </section>

      <section>
        <h2>Secciones</h2>
        <ul>
          <li>
            <b>Inicio:</b> «Seguir viendo» y tus packs como carpetas. Arriba eliges <b>Guardado en la app</b> o <b>En línea</b>, y con los
            botones <b>Todo · Vídeos · Audio · Documentos</b> ves solo un tipo de archivo. Los packs, guardados y en línea, se pueden ordenar
            de la A a la Z, por añadidos recientemente o por el tiempo que les has dedicado (se cuenta mientras suena el reproductor o un
            short). En «En línea», el botón <b>Guardados</b> deja solo los packs que ya tienes en la app.
          </li>
          <li>
            <b>Shorts:</b> fragmentos de 30–60 s de los vídeos de tus packs guardados, cortados al final de una frase y sin mezclar
            capítulos. Cada 4 shorts sale una pregunta sobre lo que acabas de ver (o una que toca repasar). Cada ronda termina con un
            resumen: la siguiente solo empieza si tocas «Otra ronda». «Ver desde aquí» abre el vídeo completo en ese momento.
          </li>
          <li>
            <b>Buscar:</b> busca en los packs guardados y en línea por el nombre del pack o de cualquiera de sus archivos (sin importar
            tildes ni mayúsculas).
          </li>
          <li>
            <b>En este dispositivo:</b> abre archivos o una carpeta del móvil u ordenador sin copiarlos a la app, y los tests sueltos.
          </li>
        </ul>
      </section>

      <section>
        <h2>Formatos</h2>
        <ul>
          <li>
            <b>En todas partes:</b> M4B, M4A, MP4, M4V, MP3, AAC, WAV.
          </li>
          <li>
            <b>Solo en PC (Chrome/Edge):</b> WebM, OGG/Opus y muchos MKV. El iPhone no reproduce WebM, OGG ni MKV.
          </li>
          <li>
            <b>Capítulos</b>, por este orden: un archivo <code>nombre.chapters.vtt</code> junto al archivo, capítulos incrustados en M4B/MP4
            (Nero o QuickTime) o capítulos ID3 en MP3. Sin ninguno, el archivo se reproduce igual y pone «Sin capítulos».
          </li>
          <li>
            <b>Subtítulos:</b> un archivo <code>nombre.captions.vtt</code> se muestra como una línea de transcripción en el audio o como
            subtítulos en el vídeo. Los subtítulos incrustados en un MP4 se ven en el iPhone cuando no hay .vtt; si lo hay, solo se muestra
            el .vtt (nunca los dos).
          </li>
          <li>
            <b>Test:</b> un archivo <code>nombre.quiz.json</code> (lo hace la skill quizmake) añade tarjetas y preguntas. Elígelo junto con
            el archivo.
          </li>
          <li>
            <b>Leer a la vez:</b> un archivo <code>nombre.pdf</code> (Kokoromake hace uno con el texto narrado) añade un botón de libro al
            reproductor. Muestra el PDF junto al vídeo (debajo cuando la pantalla está en vertical); arrastra la barra entre los dos para
            cambiar el tamaño, desplázate libremente y usa «Capítulo actual» para ir a la parte que está sonando. Tecla: T. También vale un
            PDF llamado <code>nombre - Guion.pdf</code> (cualquier cosa tras el nombre). Toca la fila Texto de un pack para leer el PDF solo.
          </li>
          <li>
            <b>En cualquier PDF:</b> pellizca con dos dedos para hacer zoom (Ctrl + rueda en PC; toca el % para volver al ancho de página).
            El botón de la cinta marca la página; el botón de lista muestra tus marcadores y notas y te lleva a ellos. El botón del lápiz
            abre Resaltar, Subrayar y Nota con cuatro colores: arrastra sobre el texto (se ajusta a las líneas) o toca donde va una nota;
            con dos dedos te sigues desplazando y haciendo zoom. Toca una marca para añadirle una nota, cambiar su color o borrarla. Todo se
            queda en este dispositivo, para ese PDF (por nombre y tamaño), junto al reproductor y abierto solo.
          </li>
          <li>
            <b>Tamaño de letra:</b> el botón <b>Aa</b> pasa el PDF a modo texto: solo el texto, ajustado al ancho de la pantalla, con A− / A+
            para elegir el tamaño (se recuerda). No muestra imágenes ni marcas; toca «pág. N» o vuelve a tocar Aa para ver las páginas en ese
            mismo punto.
          </li>
          <li>
            <b>Práctica:</b> una página de práctica <code>.html</code> de un pack se abre dentro de la app, aislada del resto. Su progreso
            se guarda en este dispositivo.
          </li>
        </ul>
      </section>

      <section>
        <h2>Tests y Estudiar</h2>
        <ul>
          <li>
            <b>Durante la reproducción</b> no salen preguntas, salvo que las actives: para todos los vídeos en Ajustes → «Preguntas durante la
            reproducción», o solo para uno con el botón del test, arriba en el reproductor. Pueden salir al final de cada capítulo o en los puntos de control justo después de que la narración explique algo. «Hay que responder» quita el botón
            Saltar. Una respuesta incorrecta ofrece «Volver a la explicación».
          </li>
          <li>
            <b>Estudiar</b> (desde el botón del test o desde un pack) funciona sin el vídeo. Cada ronda al azar elige preguntas nuevas y
            mezcla las preguntas y sus respuestas; las que toca repasar y las que fallaste salen más a menudo. Las tarjetas se puntúan
            Otra vez / Difícil / Bien / Fácil, y eso decide cuándo vuelven (repetición espaciada).
          </li>
          <li>
            <b>Tipos de pregunta:</b> tarjetas, test (una correcta), verdadero o falso y «varias correctas». En estas últimas marca todas las
            que creas correctas (pueden ser una, varias, todas o ninguna) y pulsa Comprobar; solo cuenta como acierto si marcas exactamente
            las correctas. En Estudiar → «Tipos de pregunta» (o en Ajustes) eliges qué tipos salen, cuántos de cada uno en una ronda al azar
            y si van mezclados o por tipos en el orden que quieras.
          </li>
          <li>El progreso se guarda solo en este dispositivo; no se comparte entre dispositivos ni personas.</li>
        </ul>
      </section>

      <section>
        <h2>Pasar archivos al iPhone</h2>
        <ol>
          <li>Pon los archivos en iCloud Drive o OneDrive en el PC (o envíalos por AirDrop y guárdalos en Archivos).</li>
          <li>
            En el iPhone, ve a En este dispositivo, toca «Abrir archivo(s)», busca la carpeta en el selector de Archivos y elige el archivo
            junto con sus .vtt.
          </li>
          <li>Si los .vtt salen en gris, usa «Elige cualquier tipo de archivo».</li>
          <li>
            <b>Salir de la app durante un vídeo:</b> el sonido sigue (funcionan los controles de la pantalla de bloqueo) y el vídeo continúa
            desde ahí al volver. Para un minirreproductor flotante, toca el botón de imagen en imagen antes de salir. En el iPhone solo
            funciona en una pestaña de Safari: Apple no lo permite en las apps añadidas a la pantalla de inicio (allí el sonido sigue
            igualmente).
          </li>
          <li>
            Un <b>.zip de estudio</b> (con el archivo, los .vtt y el .quiz.json dentro) se puede elegir solo: la app lo lee tal cual, sin
            descomprimir. El botón ⤓ de un pack lo guarda con sus .vtt y tests como un .zip (PC: diálogo de guardar; móvil: menú
            compartir → Guardar en Archivos). Los zips se guardan sin compresión para que los vídeos grandes se abran al instante. Para guardarlo directamente en la app, usa <b>Añadir zip</b> en «Guardado en la app». Una descarga o un guardado en curso se puede parar con <b>Cancelar</b>.
          </li>
          <li>
            <b>Packs en línea:</b> los packs de estudio también pueden estar en un repo privado de GitHub. Toca «Conectar un repo»,
            escríbelo como propietario/nombre y pega un token fine-grained que solo pueda leer ese repo (Contents: Read-only). El token se
            queda en este dispositivo. Cada pack muestra sus archivos sin descargar nada: toca uno para abrirlo en línea (solo se descarga
            ese archivo, hasta que cierres la app) o «Guardar en la app» para descargar el pack entero y usarlo sin conexión. Para guardar
            solo un archivo, toca «Guardar» en su fila: un vídeo se guarda con sus capítulos, subtítulos, test y PDF. El botón de
            descarga junto a un pack lo guarda como un zip en tu dispositivo. Cuando un archivo que guardaste (o un test que abriste) cambia
            en GitHub (por ejemplo, un PDF corregido o un test con imágenes nuevas), el pack muestra «Actualizar», que descarga solo lo que
            ha cambiado; tu progreso en los tests se mantiene. Toca «Actualizar» arriba para que la app vea los cambios. Los archivos grandes guardados
            en partes .001/.002 se unen solos. La app solo descarga; nunca sube nada.
          </li>
          <li>Con archivos de OneDrive, asegúrate de que estén descargados («Mantener sin conexión») o el selector tendrá que bajarlos antes.</li>
        </ol>
      </section>

      <section>
        <h2>Guardar en la app</h2>
        <p>
          En el iPhone, la app no puede volver a abrir sola un archivo de Archivos. «Guardar en la app» copia el archivo (y sus .vtt) al
          almacenamiento privado de la app, para que se abra a un toque, incluso sin conexión y después de que iOS cierre la app. Un pack
          (un zip o una carpeta) se guarda como una carpeta, con sus archivos etiquetados Vídeo, Audio, Texto, Test y Práctica; la papelera
          junto al pack lo borra entero, la papelera de una fila solo ese archivo, y «Borrar todo» lo vacía. El material de origen de un
          pack (su subcarpeta «Source - …») está en la pestaña Origen del pack: primero el PDF de origen marcado y luego los archivos
          originales; los PDF, imágenes y textos se abren en la app, el resto se puede guardar en el dispositivo. Los archivos que no están
          guardados ponen «Vuelve a elegir el archivo para seguir» en Seguir viendo; en cuanto lo eliges, salta directamente a donde lo
          dejaste. Si el espacio usado es mucho mayor que el de los archivos guardados, «Limpiar» borra lo que sobró de descargas sin terminar.
        </p>
      </section>

      <section>
        <h2>Segundo plano y pantalla de bloqueo</h2>
        <p>
          El audio sigue sonando con la pantalla bloqueada o la app en segundo plano, y los botones de la pantalla de bloqueo o de los
          AirPods saltan entre capítulos.
        </p>
      </section>

      <section>
        <h2>Teclado (PC)</h2>
        <table className="keys">
          <tbody>
            <tr><td><kbd>Espacio</kbd></td><td>Reproducir / pausa</td></tr>
            <tr><td><kbd>←</kbd> <kbd>→</kbd></td><td>Atrás / adelante 10 s</td></tr>
            <tr><td><kbd>Mayús</kbd>+<kbd>←</kbd> <kbd>→</kbd></td><td>Capítulo anterior / siguiente</td></tr>
            <tr><td><kbd>↑</kbd> <kbd>↓</kbd></td><td>Volumen</td></tr>
            <tr><td><kbd>[</kbd> <kbd>]</kbd> <kbd>=</kbd></td><td>Más lento / más rápido / velocidad normal</td></tr>
            <tr><td><kbd>F</kbd> <kbd>M</kbd> <kbd>C</kbd></td><td>Pantalla completa / silenciar / capítulos</td></tr>
            <tr><td><kbd>Esc</kbd></td><td>Cerrar paneles</td></tr>
            <tr><td><kbd>↑</kbd> <kbd>↓</kbd> en Shorts</td><td>Short anterior / siguiente</td></tr>
          </tbody>
        </table>
        <p className="muted small">
          En el móvil: toca el vídeo para ver los botones grandes de atrás 10 s, pausa y adelante 10 s, y toca dos veces el tercio izquierdo
          o derecho de un vídeo para saltar 10 s. Pellizca un vídeo para acercarlo (arrastra con un dedo para moverte, pellizca hacia
          dentro o toca «Ajustar» para volver). En PC: Ctrl + rueda del ratón hace zoom.
        </p>
      </section>

      <section>
        <h2>Modo VR (visor tipo Cardboard)</h2>
        <ol>
          <li>
            <b>Importa tu visor.</b> Abre los ajustes del visor VR (el icono de las gafas) y escanea el código QR impreso en el visor, elige
            una foto de él o pega su dirección. Tendrás los mismos ajustes de lentes que usa la app Google Cardboard. Los enlaces cortos
            (goo.gl/…) no se pueden leer sin conexión: ábrelos en Safari con internet, copia la dirección final{' '}
            <code>google.com/cardboard/cfg?p=…</code> y pégala.
          </li>
          <li>
            <b>Comprueba el modelo de móvil</b> (por defecto el iPhone 13 Pro) para que los cálculos de las lentes conozcan el tamaño real de
            la pantalla, o calibra con una tarjeta bancaria.
          </li>
          <li>
            <b>Ajusta con el visor puesto:</b> usa la imagen de prueba y cambia la separación de las lentes, el desplazamiento vertical, la
            distorsión y el tamaño de la pantalla hasta que las líneas se vean rectas y se vean los dos bordes. Si llevas gafas, usa
            «Reducir para que quepa».
          </li>
          <li>
            En el reproductor, toca el icono de las gafas. Pon el móvil en horizontal y mételo en el visor. Toca la pantalla (o pulsa el
            botón del visor) para ver los controles; mira un botón 1,5 s o toca mientras lo miras. Los AirPods y los botones de la pantalla de
            bloqueo siguen funcionando.
          </li>
          <li>
            <b>Mando VR Box / Bluetooth:</b> en modo mando de juegos, la palanca se mueve entre botones (o cambia de capítulo cuando los
            controles están ocultos), el gatillo/A muestra los controles y pulsa el botón resaltado, B los oculta, X/Y reproducen o pausan,
            los botones superiores cambian de capítulo, Start muestra u oculta los controles y Select recentra. En modo iOS / música, los
            botones de reproducir y siguiente/anterior funcionan como los de los AirPods (reproducir/pausa y capítulos). Los botones de
            volumen solo cambian el volumen. Safari en el iPhone puede no ver un mando barato en modo juego: si nada responde, pon el mando
            en modo iOS / música.
          </li>
        </ol>
      </section>

      <section>
        <h2>Acerca de</h2>
        <p className="muted">
          Chapter Player versión {__APP_VERSION__}. Sin cuentas, sin seguimiento, sin conexiones a la red después de instalarla.
        </p>
      </section>
    </div>
  );
}
