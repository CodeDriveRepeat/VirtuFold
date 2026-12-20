# Manual de usuario de Veyra

[English](en.md) · [Français](fr.md)

Veyra permite gestionar máquinas virtuales, redes y discos locales. Está dirigido a cualquier persona que quiera crear un laboratorio o aprender administración de infraestructura. Esta versión alfa controla recursos reales de Linux QEMU/KVM mediante libvirt del sistema. Lea las confirmaciones: algunas acciones modifican o eliminan datos reales de los invitados.

Las capturas muestran la interfaz real con datos ficticios de documentación. Los botones siguen apareciendo en inglés en esta versión.

## Instalación e inicio

El motor actual funciona en un equipo Linux x86-64 con KVM e invitados BIOS. Los scripts de Windows/macOS son lanzadores de desarrollo; no proporcionan un motor local de virtualización funcional en esos sistemas. Los paquetes nativos están en preparación.

Cuando esté disponible el paquete previsto para Debian/Ubuntu:

```sh
sudo apt install ./veyra_0.3.0~alpha1_amd64.deb
```

Este nombre corresponde a un artefacto alfa previsto; no garantiza que ya esté publicado ni validado en su sistema. Consulte las instrucciones y la suma de comprobación de la versión. Tras instalarlo, abra **Veyra** desde el menú de aplicaciones.

Para trabajar desde el código fuente, instale Node 22 y estas dependencias Linux: `qemu-system-x86`, `qemu-utils`, `libvirt-daemon-system`, `libvirt-clients`, `python3-libvirt`, `iproute2`, `virt-viewer` y `xdg-utils`. Active la virtualización por hardware en el firmware si hace falta. Su usuario normal necesita acceso a `qemu:///system`, un pool de almacenamiento de tipo directorio llamado `default` en funcionamiento y una red activa. Pida al administrador que configure el acceso. No ejecute el servicio web como root.

Desde `apps/desktop`:

```sh
npm ci
npm run build
npm start
```

Abra [Veyra local](http://127.0.0.1:1422). Mantenga el servicio activo durante el uso. Cerrar el navegador no apaga las máquinas. No exponga este servicio local a Internet.

### Icono e inicio de sesión

Con una instalación desde fuentes, `npm run install-launcher` crea una entrada en el menú Linux. Los lanzadores de desarrollo de Windows/macOS son archivos de comandos en el escritorio. Node y el código deben permanecer en las mismas rutas.

Active el inicio automático con `npm run install-launcher -- --autostart`. Desactívelo con `npm run install-launcher -- --disable-autostart`. Es una opción voluntaria que arranca al iniciar su sesión, no antes de ella. Solo un servicio puede ocupar el puerto 1422.

## Consultar los recursos

![Vista general con datos ficticios](images/overview.png)

**Lab Overview** muestra los recursos del equipo. **Refresh host** actualiza sus estados. **Virtual Machines** permite buscar por nombre o red y filtrar por estado. Las VM de libvirt existentes pueden aparecer junto a las creadas por Veyra; eso no significa que Veyra sea propietario de todos sus archivos. Use los controles persistentes de Veyra para instalar y eliminar sus propias máquinas.

## Crear una red y una subred

![Formulario de red](images/networks.png)

1. Abra **Virtual Networks** o **Subnets**.
2. Introduzca un **Network name** único y una **Subnet (CIDR)** privada, por ejemplo `192.168.180.0/24`. Evite las redes físicas, VPN y otras redes virtuales.
3. Elija **Internal · guests and host only** para un laboratorio local. Los invitados pueden comunicarse entre sí y con el anfitrión. Este modo no los aísla del propio anfitrión. Libvirt no reenvía el tráfico hacia el exterior.
4. Elija **Internet · NAT** para acceso saliente. **Host routing table** utiliza las rutas del anfitrión. Seleccionar **Outbound NIC** limita la salida a esa interfaz física, como Wi-Fi o Ethernet. Si cambia o se desconecta, puede perderse el acceso.
5. Pulse **Create network**. Compruebe subred, puerta de enlace, rango DHCP y estado activo.

Cada red nueva tiene una subred. La primera dirección utilizable es la puerta de enlace del anfitrión; DHCP asigna direcciones a los invitados. La página Subnets muestra esta relación, pero no es un editor general de subredes. NAT no publica automáticamente los servicios invitados en Internet. Elimine redes solo después de retirar las referencias de las VM. Los controles pueden impedir eliminar una red que todavía está en uso.

## Instalar una VM persistente desde ISO

![Formulario de instalación](images/vms.png)

1. Obtenga una ISO Linux x86-64 compatible del editor y verifique la descarga. El proceso actual utiliza BIOS y red VirtIO. UEFI, TPM y la instalación de Windows 11 no están validados aquí.
2. Abra **Virtual Machines → Install from ISO**. Introduzca **VM name** y la ruta local absoluta de **Installer ISO**.
3. Elija **Virtual network**, CPU, memoria en MiB y capacidad del disco en GiB. Reserve recursos para el anfitrión. Normalmente deje **Serial port (optional)** vacío; es una opción avanzada para un colector local.
4. Pulse **Create persistent VM**. Veyra crea un disco del sistema y una copia privada de la ISO en el pool predeterminado. Conserva la ISO original.
5. Pulse **Start VM** y **Open console**. Complete el instalador del invitado en el visor separado. Seleccione el disco virtual nuevo, nunca un dispositivo del anfitrión.
6. Apague el invitado. Cuando aparezca **shut off**, pulse **Eject ISO** y después **Start VM** para arrancar desde el disco instalado.
7. Use **Reboot VM** o **Shut down** según necesite. El apagado normal depende del soporte del invitado y puede tardar. Compruebe el resultado con **Refresh VMs** o **Refresh host**.

Las definiciones y los discos persistentes sobreviven al cierre del navegador. Eliminar una VM Veyra apagada borra su disco del sistema y su copia del instalador. No borra la ISO original ni los discos de datos separados. Haga copias de seguridad antes de eliminar datos importantes. No use discos gestionados por Veyra como imágenes base de otros discos ni los gestione al mismo tiempo con otra herramienta.

## Discos de datos

![Controles de discos](images/disks.png)

1. En **Disks**, introduzca **Capacity (GiB)** y pulse **Create data disk**. QCOW2 asigna espacio de forma progresiva: la capacidad virtual difiere del espacio ocupado. El almacenamiento físico puede llenarse más adelante.
2. Apague la VM Veyra de destino. Elíjala en **Target VM** y pulse **Attach disk**.
3. Arranque el invitado. Localice el disco nuevo en su herramienta de almacenamiento. Si hace falta, cree particiones, formatee y monte el disco dentro del invitado. Veyra no realiza estos pasos automáticamente. Confirme el disco correcto antes de formatear.
4. Para desconectar el disco, apague primero el invitado y pulse **Detach disk**. Desconectar conserva los datos.
5. **Delete disk** elimina permanentemente un disco propio sin conectar. Confirme solo si ya no lo necesita. Los discos de datos sobreviven a la eliminación de la VM y requieren limpieza por separado.

**Default storage pool** y **Guest attachments** muestran volúmenes y conexiones. **Images** muestra ISO y lectores CD conectados; no es un catálogo de descargas. Instantáneas, redimensionamiento, clonación y copias de seguridad/restauración no son procesos disponibles actualmente en la interfaz.

## Entorno temporal de pruebas

Los controles temporales avanzados crean recursos reales. Las redes temporales son puentes L2 aislados, sin DHCP ni puerta de enlace. Los discos temporales son QCOW2 de 64 MiB. Las VM Linux temporales usan un kernel/initrd suministrado, un perfil pequeño fijo y una red/disco temporal seleccionado. Es un proceso para pruebas desechables, no para instalar desde ISO.

La propiedad se sigue durante la sesión del servicio. Elimine primero las VM temporales, después sus discos y redes, antes de reiniciar el servicio. Eliminar una VM temporal fuerza su apagado y borra su definición; no es un apagado normal. No guarde datos importantes aquí. Para el uso habitual, utilice la instalación persistente.

## Apariencia y accesibilidad

![Ajustes de apariencia](images/settings.png)

Seleccione **Dark**, **Light** o **High contrast** desde el botón de tema o **Settings**. La elección se guarda localmente en el navegador. Use Tab para recorrer controles y el zoom del navegador para ampliar texto. Estos manuales traducidos no implican una interfaz traducida ni una validación completa con lectores de pantalla.

## Solución de problemas

| Síntoma | Qué comprobar |
| --- | --- |
| Página inaccesible | Inicie el servicio, use el puerto 1422 y lea los errores del terminal. |
| Puerto ocupado | Abra la instancia existente o detenga su anterior proceso Veyra. |
| Error de inventario o permisos | Compruebe libvirt del sistema, KVM, permisos y pool predeterminado; no evite las protecciones. |
| La VM no arranca | Compruebe memoria, espacio, compatibilidad y mensaje de error. |
| ISO rechazada | Use la ruta absoluta de un archivo ISO real y legible. |
| Vuelve el instalador | Apague, expulse la ISO y arranque otra vez. |
| No se abre la consola | Instale `virt-viewer` y compruebe la sesión gráfica del anfitrión. |
| Invitado sin Internet | Revise DHCP, rutas/DNS, NAT e interfaz de salida. Internal no permite reenvío exterior. |
| Disco invisible | Confirme la conexión a la VM apagada correcta e inspeccione sus discos tras arrancar. |
| No permite desconectar/eliminar | Apague la VM, quite referencias y conserve el mensaje de error. |
| Estado desactualizado | Actualice y espere a que termine la operación del invitado. |

Al informar de un problema, incluya versión de Veyra, sistema anfitrión, acción y error. Quite nombres privados, rutas y datos de invitados de capturas compartidas. Las pruebas Linux cubren instalación, arranque desde disco, reinicio invitado, persistencia y red; no garantizan preparación para producción ni compatibilidad con todos los invitados.
