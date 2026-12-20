# Manual de usuario de VirtuFold

[English](en.md) · [Français](fr.md) · [Español](es.md) · [Italiano](it.md) · [Deutsch](de.md)

**Cambio de nombre a VirtuFold, 2026-12-20:** este manual describe el candidato de código fuente 0.3.2-beta.1. No se ha publicado ninguna versión de VirtuFold. El borrador privado Veyra 0.3.1-beta.1 y sus artefactos verificados conservan sus nombres y bytes originales. La calificación sigue en **NO-GO para publicación**. Las rutas e identificadores usan ahora VirtuFold/virtufold; no se migran los datos anteriores de Veyra. Las capturas anteriores conservan el nombre antiguo. Consulte el [estado de la documentación](../README.md).

VirtuFold permite gestionar máquinas virtuales, redes y discos locales. Está dirigido a cualquier persona que quiera crear un laboratorio o aprender administración de infraestructura. El motor Linux controla recursos reales QEMU/KVM mediante libvirt del sistema; los paquetes beta Windows/macOS usan directamente QEMU incluido. Lea las confirmaciones: algunas acciones modifican o eliminan datos reales de los invitados.

Las capturas muestran la interfaz real con datos ficticios de documentación. Los botones siguen apareciendo en inglés en esta versión.

## Instalación e inicio

Linux utiliza KVM y libvirt del sistema. El prototipo Windows/macOS usa QEMU x86-64 con selección explícita de la aceleración. Son candidatos beta pendientes de verificación en cada plataforma y firma; no implican descargas publicadas ni preparación para producción.

Cuando esté disponible el paquete previsto para Debian/Ubuntu:

La compilación Linux produce `virtufold_0.3.2~beta1_amd64.deb` (Version de Debian `0.3.2~beta1`). Es un nombre de candidato, no una descarga disponible.

```sh
sudo apt install ./virtufold_0.3.2~beta1_amd64.deb
```

Este nombre corresponde a un artefacto beta previsto; no garantiza que ya esté publicado ni validado en su sistema. Consulte las instrucciones y la suma de comprobación de la versión. Tras instalarlo, abra **VirtuFold** desde el menú de aplicaciones.

### Paquete candidato Windows

Ejecute el instalador candidato **VirtuFold-0.3.2-beta.1-Windows-x64.exe** proporcionado por el proyecto. Instala para su usuario en `%LOCALAPPDATA%\Programs\VirtuFold`, sin una instalación de administrador para todo el sistema. Abra **VirtuFold** desde Inicio. Incluye Node y QEMU; no instale libvirt. La opción **Open VirtuFold when I sign in** está desmarcada inicialmente. Márquela solo si desea inicio automático; desactive después esa entrada mediante los controles de inicio de Windows.

### Paquete candidato macOS

Abra **VirtuFold-0.3.2-beta.1-macOS-x86_64.pkg / VirtuFold-0.3.2-beta.1-macOS-arm64.pkg** correspondiente a su arquitectura. Instala **VirtuFold.app** en `/Applications`; ábrala desde Aplicaciones. Incluye Node y QEMU. Firma, notarización y verificación nativa siguen pendientes; no evite advertencias de seguridad para ejecutar una versión no fiable. Para iniciar al entrar en su sesión, agregue VirtuFold a los elementos de inicio del sistema; elimine esa entrada para desactivarlo.

### Uso y límites Windows/macOS

En **Virtual Machines → Install from ISO**, introduzca nombre y ruta absoluta de la ISO, elija CPU, memoria y disco, y seleccione **Offline** o **Internet (NAT)** en **Virtual network**. Cree y arranque la VM. Se abre automáticamente una ventana nativa QEMU, sin acción **Open console** separada. Instale el invitado, apáguelo, expulse la ISO y arranque desde disco. Los archivos se guardan en `~/VMs/VirtuFold` (`%USERPROFILE%\VMs\VirtuFold` en Windows). Eliminar una VM apagada borra perfil, disco del sistema y copia privada del instalador; conserva la ISO original.

Seleccione explícitamente un **Accelerator** disponible. El prototipo prueba WHPX en Windows x64 y HVF en Mac Intel; **TCG** es emulación por software y puede ser lenta, especialmente en Mac ARM. Si la aceleración no está disponible, se bloquea la creación o el arranque sin sustitución automática. Los flujos nativos Windows/macOS siguen pendientes de validación. Solo se ofrece el perfil Linux BIOS; firmware, Secure Boot y TPM para Windows 11 siguen sin validar.

**Offline** no proporciona adaptador de red. **Internet (NAT)** permite acceso saliente mediante la red de usuario QEMU, sin red compartida entre VM ni selección de interfaz física. Redes/subredes personalizadas, discos secundarios y entornos temporales requieren Linux libvirt. **Reset VM** realiza un reinicio inmediato con confirmación porque puede perderse trabajo sin guardar. **Shut down** solicita apagado normal.

Un supervisor independiente mantiene cada invitado QEMU al reiniciar el gestor. El gestor se reconecta y consulta el estado actual. Una identidad **Unknown** bloquea acciones incompatibles; revise el anfitrión y los registros en lugar de eliminar bloqueos. La recuperación nativa tras fallos sigue pendiente de validación. Durante una importación ISO, los controles de encendido de las demás VM siguen disponibles.

### Instalación desde fuentes (Linux)

Para trabajar desde el código fuente, instale Node 22.24.0 y estas dependencias Linux: `qemu-system-x86`, `qemu-utils`, `libvirt-daemon-system`, `libvirt-clients`, `python3-libvirt`, `iproute2`, `virt-viewer`, `xdg-utils` y `dnsmasq-base`. Active la virtualización por hardware en el firmware si hace falta. Su usuario normal necesita acceso a `qemu:///system`, un pool de almacenamiento de tipo directorio llamado `default` en funcionamiento y una red activa. Pida al administrador que configure el acceso. No ejecute el servicio web como root.

Desde `apps/desktop`, ejecute `nvm use` si nvm está instalado (Node 22.24.0), y después:

```sh
npm ci
npm run build
npm start
```

Abra [VirtuFold local](http://127.0.0.1:1422). Mantenga el servicio activo durante el uso. Cerrar el navegador no apaga las máquinas. No exponga este servicio local a Internet.

### Icono e inicio de sesión

Con una instalación desde fuentes, `npm run install-launcher` crea una entrada en el menú Linux. Los lanzadores de desarrollo de Windows/macOS son archivos de comandos en el escritorio. Node y el código deben permanecer en las mismas rutas. Estos lanzadores de fuentes son distintos de los lanzadores de paquetes descritos arriba.

Active el inicio automático con `npm run install-launcher -- --autostart`. Desactívelo con `npm run install-launcher -- --disable-autostart`. Con el paquete Linux, use `/opt/virtufold/node /opt/virtufold/scripts/launcher.mjs --autostart` o `--disable-autostart`. Es una opción voluntaria que arranca al iniciar su sesión, no antes de ella. Solo un servicio puede ocupar el puerto 1422.

## Consultar los recursos

![Vista general con datos ficticios](images/overview.png)

**Lab Overview** muestra los recursos del equipo. **Refresh host** actualiza sus estados. **Virtual Machines** permite buscar por nombre o red y filtrar por estado. Las VM de libvirt existentes pueden aparecer junto a las creadas por VirtuFold; eso no significa que VirtuFold sea propietario de todos sus archivos. Use los controles persistentes de VirtuFold para instalar y eliminar sus propias máquinas.

## Crear una red y una subred (Linux)

![Formulario de red](images/networks.png)

1. Abra **Virtual Networks**. Introduzca **VNet name** y un rango privado **VNet address space (CIDR)**, por ejemplo `192.168.180.0/24`, y pulse **Create VNet**. Evite redes físicas, VPN y otros rangos virtuales.
2. Abra **Subnets**. Seleccione **Parent VNet**, un **Subnet name** único y un **Subnet (CIDR)** contenido en ese VNet.
3. Elija **Internal · guests and host only** para comunicación entre invitados y anfitrión sin reenvío exterior, o **Internet · NAT** para acceso saliente. Internal no aísla a los invitados del anfitrión. NAT no publica automáticamente sus servicios.
4. Para NAT, **Host routing table** sigue las rutas del anfitrión. **Outbound NIC** limita la salida a esa interfaz; desconectarla puede interrumpir el acceso.
5. Pulse **Create subnet** y compruebe VNet padre, rango, red de conexión y estado. Elija esa red al crear la VM.

Cada subred tiene su propia red libvirt, puerta de enlace en el anfitrión y DHCP. No se configuran rutas entre subredes automáticamente. Las VM conectadas impiden la eliminación. Quite las subredes antes de eliminar el VNet vacío. **Resume removal** reanuda una eliminación interrumpida; **Recovery required** exige revisar la identidad antes de eliminar.

## Instalar una VM persistente desde ISO (Linux)

![Formulario de instalación](images/vms.png)

1. Obtenga una ISO Linux x86-64 compatible del editor y verifique la descarga. El proceso actual utiliza BIOS y red VirtIO. UEFI, TPM y la instalación de Windows 11 no están validados aquí.
2. Abra **Virtual Machines → Install from ISO**. Introduzca **VM name** y la ruta local absoluta de **Installer ISO**.
3. Elija explícitamente **Virtual network**; no se selecciona ninguna red por defecto. Elija CPU, memoria en MiB y capacidad del disco en GiB. Reserve recursos para el anfitrión. Normalmente deje **Serial port (optional)** vacío; es una opción avanzada para un colector local.
4. Pulse **Create persistent VM**. VirtuFold crea un disco del sistema y una copia privada de la ISO en el pool predeterminado. Conserva la ISO original.
5. Pulse **Start VM** y **Open console**. Complete el instalador del invitado en el visor separado. Seleccione el disco virtual nuevo, nunca un dispositivo del anfitrión.
6. Apague el invitado. Cuando aparezca **shut off**, pulse **Eject ISO** y después **Start VM** para arrancar desde el disco instalado.
7. Use **Reboot VM** o **Shut down** según necesite. El apagado normal depende del soporte del invitado y puede tardar. Compruebe el resultado con **Refresh VMs** o **Refresh host**.

Las definiciones y los discos persistentes sobreviven al cierre del navegador. Eliminar una VM VirtuFold apagada borra su disco del sistema y su copia del instalador. No borra la ISO original ni los discos de datos separados. Haga copias de seguridad antes de eliminar datos importantes. No use discos gestionados por VirtuFold como imágenes base de otros discos ni los gestione al mismo tiempo con otra herramienta.

## Discos de datos (Linux)

![Controles de discos](images/disks.png)

1. En **Disks**, introduzca **Capacity (GiB)** y pulse **Create data disk**. QCOW2 asigna espacio de forma progresiva: la capacidad virtual difiere del espacio ocupado. El almacenamiento físico puede llenarse más adelante.
2. Apague la VM VirtuFold de destino. Elíjala en **Target VM** y pulse **Attach disk**.
3. Arranque el invitado. Localice el disco nuevo en su herramienta de almacenamiento. Si hace falta, cree particiones, formatee y monte el disco dentro del invitado. VirtuFold no realiza estos pasos automáticamente. Confirme el disco correcto antes de formatear.
4. Para desconectar el disco, apague primero el invitado y pulse **Detach disk**. Desconectar conserva los datos.
5. **Delete disk** elimina permanentemente un disco propio sin conectar. Confirme solo si ya no lo necesita. Los discos de datos sobreviven a la eliminación de la VM y requieren limpieza por separado.

**Default storage pool** y **Guest attachments** muestran volúmenes y conexiones. **Images** muestra ISO y lectores CD conectados; no es un catálogo de descargas. Instantáneas, redimensionamiento, clonación y copias de seguridad/restauración no son procesos disponibles actualmente en la interfaz.

## Entorno temporal de pruebas (Linux)

Los controles temporales avanzados crean recursos reales. Las redes temporales son puentes L2 aislados, sin DHCP ni puerta de enlace. Los discos temporales son QCOW2 de 64 MiB. Las VM Linux temporales usan un kernel/initrd suministrado, un perfil pequeño fijo y una red/disco temporal seleccionado. Es un proceso para pruebas desechables, no para instalar desde ISO.

La propiedad se sigue durante la sesión del servicio. Elimine primero las VM temporales, después sus discos y redes, antes de reiniciar el servicio. Eliminar una VM temporal fuerza su apagado y borra su definición; no es un apagado normal. No guarde datos importantes aquí. Para el uso habitual, utilice la instalación persistente.

## Apariencia y accesibilidad

![Ajustes de apariencia](images/settings.png)

Seleccione **Dark**, **Light** o **High contrast** desde el botón de tema o **Settings**. La elección se guarda localmente en el navegador. Use Tab para recorrer controles y el zoom del navegador para ampliar texto. Estos manuales traducidos no implican una interfaz traducida ni una validación completa con lectores de pantalla.

## Solución de problemas

| Síntoma | Qué comprobar |
| --- | --- |
| Página inaccesible | Inicie el servicio, use el puerto 1422 y lea los errores del terminal. |
| Puerto ocupado | Abra la instancia existente o detenga su anterior proceso VirtuFold. |
| Error de inventario o permisos | Compruebe libvirt del sistema, KVM, permisos y pool predeterminado; no evite las protecciones. |
| La VM no arranca | Compruebe memoria, espacio, compatibilidad y mensaje de error. |
| ISO rechazada | Use la ruta absoluta de un archivo ISO real y legible. |
| Vuelve el instalador | Apague, expulse la ISO y arranque otra vez. |
| No se abre la consola | Instale `virt-viewer` y compruebe la sesión gráfica del anfitrión. |
| Invitado sin Internet | Revise DHCP, rutas/DNS, NAT e interfaz de salida. Internal no permite reenvío exterior. |
| Disco invisible | Confirme la conexión a la VM apagada correcta e inspeccione sus discos tras arrancar. |
| No permite desconectar/eliminar | Apague la VM, quite referencias y conserve el mensaje de error. |
| Estado desactualizado | Actualice y espere a que termine la operación del invitado. |

Al informar de un problema, incluya versión de VirtuFold, sistema anfitrión, acción y error. Quite nombres privados, rutas y datos de invitados de capturas compartidas. Las pruebas Linux cubren instalación, arranque desde disco, reinicio invitado, persistencia y red; no garantizan preparación para producción ni compatibilidad con todos los invitados.
