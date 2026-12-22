export function selectedBackend(platform=process.platform,args=process.argv.slice(2),env=process.env){
 const choices=args.filter(arg=>arg.startsWith('--backend='));
 if(choices.length>1)throw Error('Choose one VM backend.');
 const choice=choices[0]?.slice('--backend='.length)||env.VIRTUFOLD_BACKEND;
 if(choice&&!['direct','libvirt'].includes(choice))throw Error('VM backend must be direct or libvirt.');
 if(platform!=='linux'&&choice==='libvirt')throw Error('The libvirt backend requires Linux.');
 return choice||(platform==='linux'?'libvirt':'direct');
}
