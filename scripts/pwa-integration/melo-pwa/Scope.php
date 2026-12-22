<?php
declare(strict_types=1);
namespace FamiliaMelo\Pwa;

/**
 * Reduce a privacy-filtered GEDCOM to two reference people, their ancestors and
 * descendants (and spouses of descendants). This is a server-side boundary.
 * The module never falls back to exporting the entire tree.
 */
final class Scope
{
    private static function name(string $value): string
    {
        $name = str_replace('/', '', $value);
        return trim(preg_replace('/\s+/u', ' ', $name) ?? $name);
    }

    public static function project(string $raw, array $selectors): string
    {
        if (count($selectors) !== 2) throw new \RuntimeException('Configure duas referências.');
        $records = [];
        $key = null;
        foreach (preg_split('/\r\n|\r|\n/', $raw) ?: [] as $line) {
            if (preg_match('/^0 @([^@\s]+)@ (INDI|FAM)$/D', $line, $m)) {
                $key = $m[2].':'.$m[1];
                if (isset($records[$key])) throw new \RuntimeException('Identificador duplicado.');
                $records[$key] = ['id'=>$m[1], 'type'=>$m[2], 'lines'=>[]];
            } elseif (str_starts_with($line,'0 ')) {
                $key = null;
            } elseif ($key !== null && preg_match('/^(\d+) ([A-Z0-9_]+)(?: (.*))?$/D', $line, $m)) {
                $records[$key]['lines'][] = [(int)$m[1],$m[2],$m[3]??''];
            }
        }
        $restricted = static fn(string $s): bool => (bool)preg_match('/privacy|confidential/i',$s);
        $validFact = static function(array $lines, int $index) use ($restricted): bool {
            $level=$lines[$index][0];
            for($next=$index+1;$next<count($lines)&&$lines[$next][0]>$level;$next++){
                if($lines[$next][1]==='RESN'&&$restricted($lines[$next][2])) return false;
            }
            return true;
        };
        $persons=[];$families=[];
        foreach($records as $record){
            $lines=$record['lines'];$denied=false;
            foreach($lines as [$level,$tag,$value]) if($level===1&&$tag==='RESN'&&$restricted($value)) {$denied=true;break;}
            if($denied) continue;
            $id=$record['id'];
            if($record['type']==='INDI'){
                $name='';$sex='U';$death=false;
                foreach($lines as $i=>[$level,$tag,$value]){
                    if($level!==1||!$validFact($lines,$i))continue;
                    if($tag==='NAME'&&$name==='')$name=self::name($value);
                    if($tag==='SEX'&&in_array($value,['M','F'],true))$sex=$value;
                    if($tag==='DEAT')$death=true;
                }
                if($name===''||preg_match('/^(private|privad[oa]|privacy|confidential|desconhecid[oa]|unknown|restrit[oa])$/iu',$name))continue;
                $persons[$id]=['name'=>$name,'sex'=>$sex,'death'=>$death];
            }else{
                $family=['parents'=>[],'children'=>[]];
                foreach($lines as $i=>[$level,$tag,$value]){
                    if($level!==1||!$validFact($lines,$i)||!preg_match('/^@([^@\s]+)@$/D',$value,$m))continue;
                    if(in_array($tag,['HUSB','WIFE'],true)) $family['parents'][$tag][]=$m[1];
                    if($tag==='CHIL') $family['children'][]=$m[1];
                }
                $families[$id]=$family;
            }
        }
        // Resolve roots by exact XREF or exact full name only; never choose a homonym.
        $roots=[];
        foreach($selectors as $selector){
            if(!empty($selector['xref'])) {
                $id=trim((string)$selector['xref'],'@');
                if(!isset($persons[$id]))throw new \RuntimeException('Referência configurada não está visível.');
            } elseif(!empty($selector['name'])) {
                $matches=array_keys(array_filter($persons,static fn(array $person):bool=>$person['name']===self::name((string)$selector['name'])));
                if(count($matches)!==1)throw new \RuntimeException('Nome de referência ausente ou ambíguo. Configure o XREF.');
                $id=$matches[0];
            }else throw new \RuntimeException('Configure cada referência com XREF ou nome completo.');
            $roots[]=$id;
        }
        if(count(array_unique($roots))!==2)throw new \RuntimeException('As duas referências devem ser distintas.');
        $parents=[];$children=[];$spouses=[];$couple=false;
        foreach($families as $fid=>$family){
            $ps=array_values(array_unique(array_merge(...array_values($family['parents']?:[[]]))));
            $ps=array_values(array_filter($ps,static fn($x)=>isset($persons[$x])));
            $cs=array_values(array_filter(array_unique($family['children']),static fn($x)=>isset($persons[$x])));
            if(in_array($roots[0],$ps,true)&&in_array($roots[1],$ps,true))$couple=true;
            foreach($ps as $p){foreach($ps as $s)if($p!==$s)$spouses[$p][]=$s;foreach($cs as $c)if($p!==$c){$parents[$c][]=$p;$children[$p][]=$c;}}
        }
        if(!$couple)throw new \RuntimeException('As referências não foram encontradas no mesmo núcleo familiar visível.');
        $walk=static function(array $starts,array $links):array {
            $seen=array_fill_keys($starts,true);$queue=$starts;
            for($i=0;$i<count($queue);$i++)foreach($links[$queue[$i]]??[] as $id)if(!isset($seen[$id])){$seen[$id]=true;$queue[]=$id;}
            return $seen;
        };
        $anc=$walk($roots,$parents);$desc=$walk($roots,$children);$keep=$anc+$desc;
        foreach(array_keys($desc) as $id)foreach($spouses[$id]??[] as $spouse)$keep[$spouse]=true;
        $out=['0 HEAD','1 CHAR UTF-8','1 _MELO_ROOT @'.$roots[0].'@','1 _MELO_ROOT @'.$roots[1].'@'];
        foreach($persons as $id=>$person){
            if(!isset($keep[$id]))continue;
            $out[]='0 @'.$id.'@ INDI';$out[]='1 NAME '.$person['name'];$out[]='1 SEX '.$person['sex'];if($person['death'])$out[]='1 DEAT Y';
        }
        foreach($families as $id=>$family){
            $links=[];
            foreach($family['parents'] as $tag=>$ids)foreach($ids as $p)if(isset($keep[$p]))$links[]='1 '.$tag.' @'.$p.'@';
            foreach($family['children'] as $c)if(isset($keep[$c]))$links[]='1 CHIL @'.$c.'@';
            if(count($links)<2)continue;
            $out[]='0 @'.$id.'@ FAM';array_push($out,...$links);
        }
        $out[]='0 TRLR';
        return implode("\n",$out)."\n";
    }
}
