export {connect as start} from './online.mjs';
export function statement(text){
  const node=document.createElement('p');
  node.textContent=text;
  return node;
}
