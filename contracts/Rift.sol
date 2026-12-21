// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import '@openzeppelin/contracts/token/ERC721/extensions/ERC721Enumerable.sol';
import '@openzeppelin/contracts/utils/Strings.sol';
interface Coordinator {
 struct Request {bytes32 keyHash;uint256 subId;uint16 requestConfirmations;uint32 callbackGasLimit;uint32 numWords;bytes extraArgs;}
 function requestRandomWords(Request calldata) external returns(uint256);
}
contract Rift is ERC721Enumerable {
 Coordinator public immutable coordinator;
 uint256 public immutable subscription;
 uint256 public immutable price;
 bytes32 public immutable gasLane;
 bytes32 public immutable manifest;
 address payable public immutable treasury;
 uint256[4] private remaining;
 uint256[4] private boundary;
 uint256 private size;
 string private base;
 uint256 public pending;
 mapping(uint256=>uint256) private swapped;
 mapping(uint256=>uint256) public revealed;
 event Bought(uint256 indexed request,address indexed buyer);
 event Revealed(uint256 indexed request,uint256 index);
 constructor(Coordinator coord,uint256 sub,bytes32 lane,uint256 cost,bytes32 digest,uint256[4] memory quotas,string memory metadata,address payable recipient) ERC721('Riftvault Genesis','RIFT') {
  require(address(coord)!=address(0)&&digest!=0&&recipient!=address(0)&&cost>0);
  coordinator=coord;subscription=sub;gasLane=lane;price=cost;manifest=digest;treasury=recipient;base=metadata;remaining=quotas;
  for(uint i;i<4;i++){size+=quotas[i];boundary[i]=size;}
 }
 function inventory() external view returns(uint256[4] memory){return remaining;}
 function buyPack() external payable {
  require(msg.value==price&&pending==0&&size>0);pending=type(uint256).max;
  bytes memory args=abi.encodeWithSelector(bytes4(keccak256('VRF ExtraArgsV1')),false);
  uint id=coordinator.requestRandomWords(Coordinator.Request(gasLane,subscription,10,420000,1,args));require(id!=0);
  pending=id;_mint(msg.sender,id);emit Bought(id,msg.sender);
 }
 function entry(uint i) private view returns(uint){return swapped[i]==0?i+1:swapped[i];}
 function rawFulfillRandomWords(uint id,uint256[] calldata words) external {
  require(msg.sender==address(coordinator));if(id!=pending||id==0||revealed[id]!=0)return;
  uint i=words[0]%size;uint art=entry(i);swapped[i]=entry(--size);delete swapped[size];
  for(uint n;n<4;n++){if(art<=boundary[n]){remaining[n]--;break;}}
  revealed[id]=art;pending=0;emit Revealed(id,art);
 }
 function tokenURI(uint256 id) public view override returns(string memory){_requireOwned(id);return string.concat(base,Strings.toString(revealed[id]),'.json');}
 function withdraw() external {require(msg.sender==treasury);(bool ok,)=treasury.call{value:address(this).balance}('');require(ok);}
}
