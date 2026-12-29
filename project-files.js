// SPDX-License-Identifier: AGPL-3.0-or-later
// Only the files selected in this picker are considered. Never dereference
// locations supplied by a project, or use hidden platform data.
const content=/^draft_(?:content|info)\.json$/i
const folder=file=>file.webkitRelativePath?.split('/').slice(0,-1).join('/')||''
export function projectFiles(picked){
  if(picked.length>8192)throw Error('Select a single project folder with fewer than 8,192 files.')
  const found=picked.filter(file=>content.test(file.name))
  if(!found.length)throw Error('Choose a local project containing draft_content.json or draft_info.json.')
  // Prefer a project's own document over nested sequence metadata.
  const depth=Math.min(...found.map(file=>folder(file).split('/').length))
  const roots=found.filter(file=>folder(file).split('/').length===depth)
  const names=new Set(roots.map(folder))
  if(names.size!==1)throw Error('Several projects found. Choose one project folder at a time.')
  const drafts=roots.sort((a,b)=>Number(/^draft_info/i.test(a.name))-Number(/^draft_info/i.test(b.name)))
  if(new Set(drafts.map(file=>file.name.toLowerCase())).size!==drafts.length)
    throw Error('Several projects found. Select the files from only one project.')
  const prefix=folder(roots[0])
  const files=picked.filter(file=>
    !content.test(file.name)&&/^(video|image)\//.test(file.type)&&
    (!prefix||file.webkitRelativePath?.startsWith(prefix+'/')))
  return {drafts,files}
}
